interface StatusIndicatorProps {
  isStreaming: boolean;
}

export function StatusIndicator({ isStreaming }: StatusIndicatorProps) {
  if (!isStreaming) return null;

  return (
    <div className="status-indicator">
      <div className="typing-dots">
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </div>
      <span>Thinking...</span>
    </div>
  );
}
