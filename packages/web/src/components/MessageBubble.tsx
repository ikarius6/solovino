import { useState, useCallback } from 'react';
import { Streamdown } from 'streamdown';
import { StatusIndicator } from './StatusIndicator';
import { Icon } from './Icon';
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
          <Icon name="user" size={14} />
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
                  <Icon name="check" size={14} />
                ) : (
                  <Icon name="copy" size={14} />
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
                  <Icon name="info" size={12} />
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
