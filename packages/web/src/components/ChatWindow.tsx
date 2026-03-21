import { useRef, useEffect } from 'react';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import { StatusIndicator } from './StatusIndicator';
import type { Message } from '../types';

interface ChatWindowProps {
  messages: Message[];
  isStreaming: boolean;
  onSend: (message: string) => void;
}

export function ChatWindow({ messages, isStreaming, onSend }: ChatWindowProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <main className="chat-area">
      <div className="chat-header">
        <span className="chat-header-title">
          {messages.length > 0
            ? `${messages.length} message${messages.length > 1 ? 's' : ''}`
            : 'New conversation'}
        </span>
      </div>

      {messages.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">🐕</div>
          <h1 className="empty-state-title">Solovino</h1>
          <p className="empty-state-subtitle">
            Start a conversation. I remember context across messages using
            intelligent summarization — even after thousands of turns.
          </p>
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
            <StatusIndicator isStreaming={isStreaming} />
            <div ref={messagesEndRef} />
          </div>
        </div>
      )}

      <ChatInput onSend={onSend} disabled={isStreaming} />
    </main>
  );
}
