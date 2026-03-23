import { useState, useCallback } from 'react';
import { Streamdown } from 'streamdown';
import { StatusIndicator } from './StatusIndicator';
import { Icon } from './Icon';
import type { Message } from '../types';
import type { TtsStatus } from '../hooks/useTts';

interface MessageBubbleProps {
  message: Message;
  isStreaming: boolean;
  searchStatus?: string | null;
  ttsAvailable?: boolean;
  ttsStatus?: TtsStatus;
  onTtsSpeak?: (messageId: string | number, text: string) => void;
  onTtsStop?: () => void;
}

export function MessageBubble({ message, isStreaming, searchStatus, ttsAvailable, ttsStatus, onTtsSpeak, onTtsStop }: MessageBubbleProps) {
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
          <>
            {message.attachments && message.attachments.length > 0 && (
              <div className="message-attachments">
                {message.attachments.filter(a => a.isImage).length > 0 && (
                  <div className="attachment-images">
                    {message.attachments.filter(a => a.isImage).map((a, i) => (
                      <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="attachment-image-link">
                        <img src={a.url} alt={a.name} className="attachment-image" />
                      </a>
                    ))}
                  </div>
                )}
                {message.attachments.filter(a => !a.isImage).length > 0 && (
                  <div className="attachment-files">
                    {message.attachments.filter(a => !a.isImage).map((a, i) => (
                      <span key={i} className="attachment-file-chip">
                        <Icon name="file" size={12} />
                        <span>{a.name}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            <p>{message.content}</p>
          </>
        ) : (
          <>
            {message.content && !isActiveStream && (
              <div className="message-actions">
                {ttsAvailable && onTtsSpeak && (
                  <button
                    className={`tts-btn${ttsStatus === 'playing' ? ' tts-playing' : ''}${ttsStatus === 'loading' ? ' tts-loading' : ''}`}
                    onClick={() => {
                      if (ttsStatus === 'playing' || ttsStatus === 'loading') {
                        onTtsStop?.();
                      } else {
                        onTtsSpeak(message.id, message.content);
                      }
                    }}
                    title={ttsStatus === 'playing' ? 'Detener audio' : ttsStatus === 'loading' ? 'Cargando...' : 'Leer en voz alta'}
                    disabled={ttsStatus === 'loading'}
                  >
                    {ttsStatus === 'loading' ? (
                      <Icon name="loader" size={14} />
                    ) : ttsStatus === 'playing' ? (
                      <Icon name="square" size={14} />
                    ) : (
                      <Icon name="volume-2" size={14} />
                    )}
                  </button>
                )}
                <button className="copy-message-btn" onClick={handleCopy} title="Copiar mensaje">
                  {copied ? (
                    <Icon name="check" size={14} />
                  ) : (
                    <Icon name="copy" size={14} />
                  )}
                </button>
              </div>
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
