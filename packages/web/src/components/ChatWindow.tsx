import { useRef, useEffect } from 'react';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import { StatusIndicator } from './StatusIndicator';
import type { Message } from '../types';

interface ChatWindowProps {
  messages: Message[];
  isStreaming: boolean;
  searchStatus: string | null;
  onSend: (message: string, files?: File[]) => void;
  onToggleSidebar?: () => void;
}

export function ChatWindow({ messages, isStreaming, searchStatus, onSend, onToggleSidebar }: ChatWindowProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <main className="chat-area">
      <button className="mobile-menu-btn" onClick={onToggleSidebar} aria-label="Toggle sidebar">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>
      {messages.length > 0 && (
        <div className="chat-header">
          <span className="chat-header-title">
            {messages.length} mensaje{messages.length > 1 ? 's' : ''} en el hilo
          </span>
        </div>
      )}

      {messages.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><img src="/bot.svg" alt="Solovino" width="64" height="64" /></div>
          <h1 className="empty-state-title">Solovino</h1>
          <p className="empty-state-subtitle">
            Tu mascota virtual que siempre está contigo
          </p>
          <p className="empty-state-hint">Presiona Enter para enviar</p>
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
