import { Streamdown } from 'streamdown';
import type { Message } from '../types';

interface MessageBubbleProps {
  message: Message;
  isStreaming: boolean;
}

export function MessageBubble({ message, isStreaming }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const isActiveStream = isStreaming && !isUser;

  return (
    <div className="message">
      <div className={`message-avatar ${message.role}`}>
        {isUser ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        ) : '🐕'}
      </div>
      <div className={`message-content ${message.role}`}>
        {isUser ? (
          <p>{message.content}</p>
        ) : (
          <Streamdown isAnimating={isActiveStream} controls={{ table: false }}>
            {message.content}
          </Streamdown>
        )}
      </div>
    </div>
  );
}
