import { useRef, useEffect, useCallback } from 'react';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import { Icon } from './Icon';
import type { Message } from '../types';
import type { TtsStatus } from '../hooks/useTts';
import type { GroqModel } from '../api/chat';

interface ChatWindowProps {
  messages: Message[];
  isStreaming: boolean;
  searchStatus: string | null;
  error: string | null;
  onCancel: () => void;
  onSend: (message: string, files?: File[]) => void;
  onToggleSidebar?: () => void;
  ttsAvailable?: boolean;
  ttsStatus?: TtsStatus;
  activeTtsId?: string | number | null;
  onTtsSpeak?: (messageId: string | number, text: string) => void;
  onTtsStop?: () => void;
  models?: GroqModel[];
  selectedModel?: string;
  onModelChange?: (model: string) => void;
}

const SCROLL_THRESHOLD = 150; // px from bottom to consider "near bottom"

export function ChatWindow({ messages, isStreaming, searchStatus, error, onCancel, onSend, onToggleSidebar, ttsAvailable, ttsStatus, activeTtsId, onTtsSpeak, onTtsStop, models, selectedModel, onModelChange }: ChatWindowProps) {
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
        <Icon name="menu" size={20} />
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
                ttsAvailable={ttsAvailable}
                ttsStatus={activeTtsId === msg.id ? ttsStatus : undefined}
                onTtsSpeak={onTtsSpeak}
                onTtsStop={onTtsStop}
              />
            ))}
            <div ref={messagesEndRef} />
          </div>
        </div>
      )}

      {error && (
        <div className="error-message">
          <Icon name="alert-circle" size={18} />
          {error}
        </div>
      )}

      <ChatInput onSend={onSend} onCancel={onCancel} disabled={isStreaming} isStreaming={isStreaming} models={models} selectedModel={selectedModel} onModelChange={onModelChange} />
    </main>
  );
}
