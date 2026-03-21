import type { ChatCompletionChunk } from 'groq-sdk/resources/chat/completions';
import { config } from '../config.js';
import { ConversationRepository } from '../database/repositories/conversation.repository.js';
import { MessageRepository } from '../database/repositories/message.repository.js';
import { KeyManager } from './key-manager.service.js';
import { estimateMessagesTokens, estimateTokens } from './token-counter.service.js';
import type { Message } from '../types/index.js';

const MAX_RETRIES = 3;
const KEEP_RECENT_MESSAGES = 5;

export class ChatService {
  constructor(
    private conversationRepo: ConversationRepository,
    private messageRepo: MessageRepository,
    private keyManager: KeyManager,
  ) {}

  /**
   * Streams a chat response for the given conversation.
   * Handles context compaction when token threshold is exceeded.
   * Returns an async iterable of string chunks.
   */
  async *streamChat(conversationId: string, userMessage: string): AsyncGenerator<string> {
    // 1. Ensure conversation exists
    let conversation = this.conversationRepo.getById(conversationId);
    if (!conversation) {
      conversation = this.conversationRepo.create(conversationId);
    }

    // 2. Save the user message
    this.messageRepo.create(conversationId, 'user', userMessage);

    // 3. Load full history
    let messages = this.messageRepo.getByConversation(conversationId);
    let summary = conversation.summary;

    // 4. Check if compaction is needed
    const currentTokens = estimateMessagesTokens(messages) + estimateTokens(summary);
    if (currentTokens > config.tokenThreshold) {
      console.log(
        `[ChatService] Compaction triggered for ${conversationId} ` +
        `(${currentTokens} tokens > ${config.tokenThreshold} threshold)`
      );
      summary = await this.compactContext(conversationId, summary, messages);
      // After compaction, only keep recent messages
      this.messageRepo.deleteOlderThan(conversationId, KEEP_RECENT_MESSAGES);
      messages = this.messageRepo.getRecent(conversationId, KEEP_RECENT_MESSAGES);
    }

    // 5. Build the prompt
    const systemPrompt = summary
      ? `Eres Solovino, un asistente útil y amigable. Siempre respondes en español. Aquí tienes el contexto de nuestra conversación anterior:\n\n${summary}`
      : 'Eres Solovino, un asistente útil y amigable. Siempre respondes en español.';

    const promptMessages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
      { role: 'system', content: systemPrompt },
      ...messages.map(m => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
    ];

    // 6. Stream chat completion with retry on rate limit
    let fullResponse = '';

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const { client, key } = this.keyManager.getNextClient();

      try {
        const stream = await client.chat.completions.create({
          model: config.chatModel,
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

        // Success — save the complete assistant response
        this.messageRepo.create(conversationId, 'assistant', fullResponse);

        // Update token estimate
        const newTotal = estimateMessagesTokens([
          ...messages.map(m => ({ role: m.role, content: m.content })),
          { role: 'assistant', content: fullResponse },
        ]);
        this.conversationRepo.updateTokens(conversationId, newTotal);

        return; // Done!
      } catch (error: any) {
        if (error?.status === 429 || error?.error?.code === 'rate_limit_exceeded') {
          console.warn(`[ChatService] Rate limited on attempt ${attempt + 1}, rotating key`);
          this.keyManager.markAsRateLimited(key);
          continue; // Retry with next key
        }
        throw error; // Non-429 errors propagate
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
              'You are a context summarizer. Combine the old summary with the recent messages ' +
              'into a new, dense summary of key facts, preferences, and context. ' +
              'Be concise but preserve all important information.',
          },
          {
            role: 'user',
            content:
              `Old summary:\n"${oldSummary || '(none)'}"\n\n` +
              `Recent messages:\n${historyText}`,
          },
        ],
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
}
