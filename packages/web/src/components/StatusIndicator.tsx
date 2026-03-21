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
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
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
