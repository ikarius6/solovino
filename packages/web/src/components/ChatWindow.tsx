import { useRef, useEffect, useCallback } from 'react';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import type { Message } from '../types';

interface ChatWindowProps {
  messages: Message[];
  isStreaming: boolean;
  searchStatus: string | null;
  error: string | null;
  onCancel: () => void;
  onSend: (message: string, files?: File[]) => void;
  onToggleSidebar?: () => void;
}

const SCROLL_THRESHOLD = 150; // px from bottom to consider "near bottom"

export function ChatWindow({ messages, isStreaming, searchStatus, error, onCancel, onSend, onToggleSidebar }: ChatWindowProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);

  // Track whether the user is near the bottom of the scroll container
  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom <= SCROLL_THRESHOLD;
  }, []);

  // Auto-scroll only if user is near the bottom
  useEffect(() => {
    if (isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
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
        <div className="messages-container" ref={containerRef} onScroll={handleScroll}>
          <div className="messages-list">
            {messages.map((msg, i) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isStreaming={isStreaming && i === messages.length - 1}
                searchStatus={isStreaming && i === messages.length - 1 ? searchStatus : null}
              />
            ))}
            <div ref={messagesEndRef} />
          </div>
        </div>
      )}

      {error && (
        <div className="error-message">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          {error}
        </div>
      )}

      <ChatInput onSend={onSend} onCancel={onCancel} disabled={isStreaming} isStreaming={isStreaming} />
    </main>
  );
}
