import type { ChatCompletionChunk, ChatCompletionCreateParamsNonStreaming } from 'groq-sdk/resources/chat/completions';
import type Groq from 'groq-sdk';
import { config } from '../config.js';
import { ConversationRepository } from '../database/repositories/conversation.repository.js';
import { MessageRepository } from '../database/repositories/message.repository.js';
import { KeyManager } from './key-manager.service.js';
import { WebSearchService } from './web-search.service.js';
import { estimateMessagesTokens, estimateTokens } from './token-counter.service.js';
import { chatTools } from '../tools/definitions.js';
import type { Message, ProcessedFile, SearchResult } from '../types/index.js';

const MAX_RETRIES = 3;
const KEEP_RECENT_MESSAGES = 5;
const MAX_TOOL_ROUNDS = 3;

type GroqMessage = Groq.Chat.ChatCompletionMessageParam;

export class ChatService {
  private webSearch: WebSearchService;

  constructor(
    private conversationRepo: ConversationRepository,
    private messageRepo: MessageRepository,
    private keyManager: KeyManager,
  ) {
    this.webSearch = new WebSearchService();
  }

  /**
   * Streams a chat response for the given conversation.
   * Handles context compaction when token threshold is exceeded.
   * Returns an async iterable of string chunks.
   */
  async *streamChat(conversationId: string, userMessage: string, files?: ProcessedFile[], modelOverride?: string): AsyncGenerator<string> {
    // 1. Ensure conversation exists
    let conversation = this.conversationRepo.getById(conversationId);
    if (!conversation) {
      conversation = this.conversationRepo.create(conversationId);
    }

    // 2. Build the message to save (with file attachment note) and the full prompt version (with file contents)
    let savedMessage = userMessage;
    let promptMessage: string | Array<{ type: string; text?: string; image_url?: { url: string } }> = userMessage;

    if (files && files.length > 0) {
      const fileNames = files.map(f => f.filename).join(', ');
      savedMessage = `${userMessage}\n\n[Archivos adjuntos: ${fileNames}]`;

      const textFiles = files.filter(f => !f.isImage);
      const imageFiles = files.filter(f => f.isImage);

      const fileBlocks = textFiles
        .map(f => `--- archivo: ${f.filename} ---\n${f.content}\n--- fin archivo ---`)
        .join('\n\n');

      if (imageFiles.length > 0) {
        // Build multimodal content array for vision
        const contentParts: Array<{ type: string; text?: string; image_url?: { url: string } }> = [];

        if (textFiles.length > 0) {
          contentParts.push({
            type: 'text',
            text: `El usuario ha adjuntado los siguientes archivos como contexto:\n\n${fileBlocks}\n\nMensaje del usuario:\n${userMessage}`,
          });
        } else {
          contentParts.push({ type: 'text', text: userMessage });
        }

        for (const img of imageFiles) {
          contentParts.push({
            type: 'image_url',
            image_url: { url: img.base64DataUrl! },
          });
        }

        promptMessage = contentParts as any;
      } else {
        promptMessage =
          `El usuario ha adjuntado los siguientes archivos como contexto:\n\n${fileBlocks}\n\nMensaje del usuario:\n${userMessage}`;
      }
    }

    // 3. Save the user message (trimmed version without full file contents)
    this.messageRepo.create(conversationId, 'user', savedMessage);

    // 4. Load full history
    let messages = this.messageRepo.getByConversation(conversationId);
    let summary = conversation.summary;

    // 4.5. If this is the first message, generate a short title in the background
    if (messages.length === 1 && !summary) {
      this.generateTitleBackground(conversationId, userMessage).catch(err => {
        console.error('[ChatService] Error generating background title:', err);
      });
    }

    // 5. Check if compaction is needed
    const fileTokens = files ? files.reduce((sum, f) => sum + f.tokens, 0) : 0;
    let baseTokens = estimateMessagesTokens(messages) + estimateTokens(summary);
    if (baseTokens + fileTokens > config.tokenThreshold) {
      console.log(
        `[ChatService] Compaction triggered for ${conversationId} ` +
        `(${baseTokens + fileTokens} tokens > ${config.tokenThreshold} threshold)`
      );
      summary = await this.compactContext(conversationId, summary, messages);
      // After compaction, only keep recent messages
      this.messageRepo.deleteOlderThan(conversationId, KEEP_RECENT_MESSAGES);
      messages = this.messageRepo.getRecent(conversationId, KEEP_RECENT_MESSAGES);
      baseTokens = estimateMessagesTokens(messages) + estimateTokens(summary);
    }

    // 6. Check that files + history fit the context window
    if (files && files.length > 0) {
      if (baseTokens + fileTokens > config.contextWindow) {
        yield JSON.stringify({
          type: 'status',
          content: 'Los archivos adjuntos son demasiado grandes para el contexto disponible. Intenta con archivos más pequeños o menos archivos.',
        });
        return;
      }
    }

    // 7. Build the prompt
    const searchHint = this.webSearch.isAvailable
      ? '\nTienes acceso a una herramienta de búsqueda web. Úsala cuando el usuario pregunte sobre eventos recientes, noticias, precios actuales, versiones de software, clima, resultados deportivos, o cualquier tema donde tus datos de entrenamiento podrían estar desactualizados.'
      : '';

    const fileHint = (files && files.length > 0)
      ? '\nEl usuario puede adjuntar archivos de texto o código como contexto. Cuando recibas archivos, analiza su contenido y responde las preguntas del usuario sobre ellos.'
      : '';

    const basePrompt = 'Eres Solovino, un asistente útil y amigable, experto en temas de desarrollo de software. Siempre respondes en español y con las mejores prácticas.';
    const systemPrompt = summary
      ? `${basePrompt}${searchHint}${fileHint}\n\nContexto de nuestra conversación anterior:\n\n${summary}`
      : `${basePrompt}${searchHint}${fileHint}`;

    // Replace the last user message content with the prompt version that includes file contents
    const historyMessages: GroqMessage[] = messages.map((m, i) => {
      if (i === messages.length - 1 && m.role === 'user' && files && files.length > 0) {
        return { role: 'user' as const, content: promptMessage as any };
      }
      return { role: m.role as 'user' | 'assistant', content: m.content };
    });

    const promptMessages: GroqMessage[] = [
      { role: 'system', content: systemPrompt },
      ...historyMessages,
    ];

    // 8. If no tools available, stream directly without the non-streaming decision step
    if (!this.webSearch.isAvailable) {
      yield* this.streamFinalResponse(conversationId, promptMessages, messages, undefined, baseTokens, modelOverride);
      return;
    }

    // 9. Tool-calling loop: LLM may request web searches before responding
    const collectedSources: SearchResult[] = [];

    for (let toolRound = 0; toolRound < MAX_TOOL_ROUNDS; toolRound++) {
      const completion = await this.callGroq(promptMessages, modelOverride);

      const choice = completion.choices[0];
      if (!choice) throw new Error('No completion choice returned');

      // If the model wants to call a tool
      const toolCalls = choice.message.tool_calls;
      if (toolCalls && toolCalls.length > 0) {
        // Append the assistant message with tool_calls
        promptMessages.push(choice.message as GroqMessage);

        // Execute each tool call
        for (const toolCall of toolCalls) {
          if (toolCall.function.name === 'web_search') {
            yield JSON.stringify({ type: 'status', content: 'Buscando en internet...' });

            const args = JSON.parse(toolCall.function.arguments);
            const results = await this.webSearch.search(args.query);

            // Collect sources for the frontend
            collectedSources.push(...results);

            const toolResultContent = results.length > 0
              ? results.map(r => `**${r.title}**\n${r.snippet}\nFuente: ${r.url}`).join('\n\n')
              : 'No se encontraron resultados relevantes.';

            promptMessages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              content: toolResultContent,
            });
          }
        }

        // Continue loop — LLM will now generate a response using the search results
        continue;
      }

      // No tool calls — stream the final response and save it
      yield* this.streamFinalResponse(conversationId, promptMessages, messages, collectedSources, baseTokens, modelOverride);
      if (collectedSources.length > 0) {
        yield JSON.stringify({ type: 'sources', sources: collectedSources });
      }
      return;
    }

    // Fallback: if we exhausted tool rounds, stream without tools
    yield* this.streamFinalResponse(conversationId, promptMessages, messages, collectedSources, baseTokens, modelOverride);
    if (collectedSources.length > 0) {
      yield JSON.stringify({ type: 'sources', sources: collectedSources });
    }
  }

  /**
   * Calls Groq (non-streaming) with tool definitions for the tool-calling decision step.
   * Retries on rate limits.
   */
  private async callGroq(
    messages: GroqMessage[],
    modelOverride?: string,
  ): Promise<Groq.Chat.ChatCompletion> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const { client, key } = this.keyManager.getNextClient();

      try {
        const params: ChatCompletionCreateParamsNonStreaming = {
          model: modelOverride || config.chatModel,
          messages,
          stream: false,
        };

        if (this.webSearch.isAvailable) {
          params.tools = chatTools;
          params.tool_choice = 'auto';
        }

        return await client.chat.completions.create(params);
      } catch (error: any) {
        if (error?.status === 429 || error?.error?.code === 'rate_limit_exceeded') {
          console.warn(`[ChatService] Rate limited on attempt ${attempt + 1}, rotating key`);
          this.keyManager.markAsRateLimited(key);
          continue;
        }
        if (error?.status === 400 && (error?.error?.error?.code === 'tool_use_failed' || String(error?.message).includes('tool_use_failed'))) {
          console.warn(`[ChatService] Tool use failed on attempt ${attempt + 1}, retrying without tools`);
          try {
            return await client.chat.completions.create({
              model: modelOverride || config.chatModel,
              messages,
              stream: false,
            });
          } catch (retryError: any) {
            if (retryError?.status === 429 || retryError?.error?.code === 'rate_limit_exceeded') {
              this.keyManager.markAsRateLimited(key);
              continue;
            }
            throw retryError;
          }
        }
        throw error;
      }
    }
    throw new Error('All API keys exhausted after retries');
  }

  /**
   * Streams the final LLM response (no tools) and saves the result.
   * Used after tool calls have been resolved.
   */
  private async *streamFinalResponse(
    conversationId: string,
    promptMessages: GroqMessage[],
    historyMessages: Message[],
    sources?: SearchResult[],
    precomputedTokens?: number,
    modelOverride?: string,
  ): AsyncGenerator<string> {
    let fullResponse = '';

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const { client, key } = this.keyManager.getNextClient();

      try {
        const stream = await client.chat.completions.create({
          model: modelOverride || config.chatModel,
          messages: promptMessages,
          stream: true,
        });

        for await (const chunk of stream as AsyncIterable<ChatCompletionChunk>) {
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) {
            fullResponse += delta;
            yield delta;
          }
        }

        // Save the complete assistant response (with sources if any)
        this.messageRepo.create(conversationId, 'assistant', fullResponse, sources && sources.length > 0 ? sources : undefined);

        // Update token estimate (reuse precomputed base if available)
        const newTotal = (precomputedTokens ?? estimateMessagesTokens(
          historyMessages.map(m => ({ role: m.role, content: m.content }))
        )) + estimateTokens(fullResponse);
        this.conversationRepo.updateTokens(conversationId, newTotal);

        return;
      } catch (error: any) {
        if (error?.status === 429 || error?.error?.code === 'rate_limit_exceeded') {
          console.warn(`[ChatService] Rate limited on streaming attempt ${attempt + 1}, rotating key`);
          this.keyManager.markAsRateLimited(key);
          continue;
        }
        throw error;
      }
    }
    throw new Error('All API keys exhausted after retries');
  }

  /**
   * Compacts the conversation context by summarizing old messages.
   * Uses a cheaper/faster model for the summarization task.
   */
  private async compactContext(
    conversationId: string,
    oldSummary: string,
    history: Message[]
  ): Promise<string> {
    const { client, key } = this.keyManager.getNextClient();

    const historyText = history
      .map(m => `${m.role}: ${m.content}`)
      .join('\n');

    try {
      const completion = await client.chat.completions.create({
        model: config.compactionModel,
        messages: [
          {
            role: 'system',
            content:
              'Eres un resumidor de contexto. Combina el resumen anterior con los mensajes recientes ' +
              'en un nuevo resumen denso con los hechos clave, preferencias y contexto. ' +
              'Sé conciso pero conserva toda la información importante.',
          },
          {
            role: 'user',
            content:
              `Resumen anterior:\n"${oldSummary || '(ninguno)'}"\n\n` +
              `Mensajes recientes:\n${historyText}`,
          },
        ],
        max_tokens: 6554,
      });

      const newSummary = completion.choices[0]?.message?.content || oldSummary;
      this.conversationRepo.updateSummary(conversationId, newSummary);

      console.log(`[ChatService] Context compacted for ${conversationId}`);
      return newSummary;
    } catch (error: any) {
      if (error?.status === 429) {
        this.keyManager.markAsRateLimited(key);
      }
      console.error('[ChatService] Compaction failed, keeping old summary:', error.message);
      return oldSummary; // Graceful fallback
    }
  }

  /**
   * Generates a short title for the conversation based on the first user message.
   * Runs in the background (fire-and-forget).
   */
  private async generateTitleBackground(conversationId: string, userMessage: string) {
    try {
      const { client } = this.keyManager.getNextClient();
      const completion = await client.chat.completions.create({
        model: config.compactionModel,
        messages: [
          {
            role: 'system',
            content: 'Genera un título muy corto (máximo 4 a 5 palabras) para esta conversación basado en el primer mensaje del usuario. Escribe solo el título, sin comillas, en tu respuesta.',
          },
          {
            role: 'user',
            content: userMessage.substring(0, 500),
          },
        ],
        max_tokens: 15,
        temperature: 0.5,
      });

      let title = completion.choices[0]?.message?.content?.trim();
      if (title) {
        // Enforce max length and remove quotes if the model added them anyway
        title = title.replace(/^["']|["']$/g, '');
      } else {
        throw new Error('Empty response from model');
      }
      this.conversationRepo.updateSummary(conversationId, title);
      console.log(`[ChatService] Generated title for ${conversationId}: ${title}`);
    } catch (error: any) {
      console.warn('[ChatService] Title generation model failed, using fallback:', error.message);
      // Fallback: use the first few words of the user's message
      const words = userMessage.trim().split(/\s+/).filter(Boolean);
      const fallbackTitle = words.slice(0, 5).join(' ') + (words.length > 5 ? '…' : '');
      this.conversationRepo.updateSummary(conversationId, fallbackTitle);
    }
  }
}
