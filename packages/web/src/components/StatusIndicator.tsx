import { Icon } from './Icon';

interface StatusIndicatorProps {
  isStreaming: boolean;
  searchStatus: string | null;
}

export function StatusIndicator({ isStreaming, searchStatus }: StatusIndicatorProps) {
  if (!isStreaming && !searchStatus) return null;

  return (
    <div className="status-indicator">
      {searchStatus ? (
        <>
          <div className="search-icon">
            <Icon name="search" size={14} />
          </div>
          <span>{searchStatus}</span>
        </>
      ) : (
        <>
          <div className="typing-dots">
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </div>
          <span>Pensando...</span>
        </>
      )}
    </div>
  );
}
