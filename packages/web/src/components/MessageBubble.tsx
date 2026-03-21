import { useState, useCallback } from 'react';
import { Streamdown } from 'streamdown';
import { StatusIndicator } from './StatusIndicator';
import type { Message } from '../types';

interface MessageBubbleProps {
  message: Message;
  isStreaming: boolean;
  searchStatus?: string | null;
}

export function MessageBubble({ message, isStreaming, searchStatus }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const isActiveStream = isStreaming && !isUser;
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(message.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [message.content]);

  return (
    <div className="message">
      <div className={`message-avatar ${message.role}`}>
        {isUser ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        ) : <img src="/bot.svg" alt="Solovino" width="14" height="14" />}
      </div>
      <div className={`message-content ${message.role}`}>
        {isUser ? (
          <p>{message.content}</p>
        ) : (
          <>
            {message.content && !isActiveStream && (
              <button className="copy-message-btn" onClick={handleCopy} title="Copiar mensaje">
                {copied ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                )}
              </button>
            )}
            {isActiveStream && !message.content ? (
              <StatusIndicator isStreaming={isStreaming} searchStatus={searchStatus ?? null} />
            ) : (
              <Streamdown isAnimating={isActiveStream} controls={{ table: false }}>
                {message.content}
              </Streamdown>
            )}
            {message.sources && message.sources.length > 0 && (
              <div className="message-sources">
                <div className="sources-label">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="16" x2="12" y2="12" />
                    <line x1="12" y1="8" x2="12.01" y2="8" />
                  </svg>
                  <span>Fuentes</span>
                </div>
                <div className="sources-list">
                  {message.sources.map((source, i) => (
                    <a
                      key={i}
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="source-chip"
                      title={source.snippet}
                    >
                      <span className="source-chip-title">{source.title}</span>
                      <span className="source-chip-domain">
                        {new URL(source.url).hostname.replace('www.', '')}
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
