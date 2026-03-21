import { useRef, useEffect } from 'react';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import { StatusIndicator } from './StatusIndicator';
import type { Message } from '../types';

interface ChatWindowProps {
  messages: Message[];
  isStreaming: boolean;
  searchStatus: string | null;
  onSend: (message: string) => void;
}

export function ChatWindow({ messages, isStreaming, searchStatus, onSend }: ChatWindowProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <main className="chat-area">
      {messages.length > 0 && (
        <div className="chat-header">
          <span className="chat-header-title">
            {messages.length} message{messages.length > 1 ? 's' : ''} in thread
          </span>
        </div>
      )}

      {messages.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">🐕</div>
          <h1 className="empty-state-title">Solovino</h1>
          <p className="empty-state-subtitle">
            A stray that found you. Start talking — I'll remember everything,
            even after thousands of turns.
          </p>
          <p className="empty-state-hint">Press Enter to send</p>
        </div>
      ) : (
        <div className="messages-container">
          <div className="messages-list">
            {messages.map((msg, i) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isStreaming={isStreaming && i === messages.length - 1}
              />
            ))}
            <StatusIndicator isStreaming={isStreaming} searchStatus={searchStatus} />
            <div ref={messagesEndRef} />
          </div>
        </div>
      )}

      <ChatInput onSend={onSend} disabled={isStreaming} />
    </main>
  );
}
