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
        {isUser ? 'U' : '🐕'}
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
