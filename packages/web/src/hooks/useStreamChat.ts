import { useState, useRef, useCallback } from 'react';
import { sendChatMessage } from '../api/chat';
import type { Message, StreamStatus, Attachment } from '../types';

interface UseStreamChatReturn {
  messages: Message[];
  status: StreamStatus;
  searchStatus: string | null;
  error: string | null;
  sendMessage: (conversationId: string, content: string, files?: File[], model?: string) => Promise<void>;
  cancelStream: () => void;
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
}

export function useStreamChat(): UseStreamChatReturn {
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<StreamStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [searchStatus, setSearchStatus] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cancelStream = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus('idle');
  }, []);

  const sendMessage = useCallback(async (conversationId: string, content: string, files?: File[], model?: string) => {
    // Build attachment previews from files (blob URLs, client-side only)
    const attachments: Attachment[] | undefined = files && files.length > 0
      ? files.map(f => ({
          name: f.name,
          type: f.type,
          url: URL.createObjectURL(f),
          isImage: f.type.startsWith('image/'),
        }))
      : undefined;

    // Add user message optimistically
    const userMessage: Message = {
      id: `temp-${Date.now()}`,
      conversation_id: conversationId,
      role: 'user',
      content,
      created_at: new Date().toISOString(),
      attachments,
    };

    setMessages(prev => [...prev, userMessage]);
    setStatus('streaming');
    setError(null);
    setSearchStatus(null);

    // Create a placeholder for the assistant response
    const assistantId = `assistant-${Date.now()}`;
    const assistantMessage: Message = {
      id: assistantId,
      conversation_id: conversationId,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
    };

    setMessages(prev => [...prev, assistantMessage]);

    // Start streaming
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const reader = await sendChatMessage(conversationId, content, controller.signal, files, model);
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || ''; // Keep the last partial line in the buffer

        for (const line of lines) {
          if (line.trim() === '') continue;
          if (line.startsWith('data: ')) {
            const data = line.slice(6).trim();
            if (data === '[DONE]') continue;

            try {
              const parsed = JSON.parse(data);
              if (parsed.error) {
                // Backend sent a streaming error instead of content
                throw new Error(parsed.error);
              }
              if (parsed.status) {
                setSearchStatus(parsed.status);
                continue;
              }
              if (parsed.sources) {
                setMessages(prev =>
                  prev.map(msg =>
                    msg.id === assistantId
                      ? { ...msg, sources: parsed.sources }
                      : msg
                  )
                );
                continue;
              }
              if (parsed.content) {
                setSearchStatus(null);
                setMessages(prev => {
                  const hasAssistantMessage = prev.some(msg => msg.id === assistantId);
                  if (!hasAssistantMessage) {
                    // Placeholder was deleted (e.g., by a fetchMessages race condition on new conversation)
                    // Re-add it here with the new content
                    return [
                      ...prev,
                      {
                        id: assistantId,
                        conversation_id: conversationId,
                        role: 'assistant',
                        content: parsed.content,
                        created_at: new Date().toISOString(),
                      }
                    ];
                  }
                  
                  return prev.map(msg =>
                    msg.id === assistantId
                      ? { ...msg, content: msg.content + parsed.content }
                      : msg
                  );
                });
              }
            } catch (e: any) {
              if (e instanceof SyntaxError) {
                // Incomplete JSON string; this shouldn't normally happen with newline-delineated full logs from the backend,
                // but if it does, it's safer to skip than throw.
                continue;
              }
              throw e; // Bubble up logical streaming errors
            }
          }
        }
      }

      setSearchStatus(null);
      setStatus('idle');
    } catch (err: any) {
      if (err.name === 'AbortError') {
        setStatus('idle');
        return;
      }
      setError(err.message || 'An error occurred');
      setStatus('error');
    } finally {
      abortRef.current = null;
    }
  }, []);

  return { messages, status, searchStatus, error, sendMessage, cancelStream, setMessages };
}
