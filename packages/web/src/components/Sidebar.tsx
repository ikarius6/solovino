import type { Conversation } from '../types';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  isCreating?: boolean;
  onDelete: (id: string) => void;
  deletingId?: string | null;
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ conversations, activeId, onSelect, onNewChat, isCreating, onDelete, deletingId, isOpen, onClose }: SidebarProps) {
  return (
    <>
      {isOpen && <div className="sidebar-overlay" onClick={onClose} />}
      <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
      <div className="sidebar-header">
        <span className="sidebar-logo">Solovino</span>
        <button className="new-chat-btn" onClick={onNewChat} disabled={isCreating} id="new-chat-button">
          {isCreating ? (
            <span className="spinner" />
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          )}
          {isCreating ? 'Creating...' : 'New'}
        </button>
      </div>

      <div className="sidebar-divider" />

      {conversations.length > 0 && (
        <div className="sidebar-label">Conversations</div>
      )}

      <div className="conversation-list">
        {conversations.length === 0 ? (
          <div className="empty-conversations">
            <span className="empty-conversations-icon">~</span>
            <span>No conversations yet</span>
          </div>
        ) : (
          conversations.map(conv => (
            <div
              key={conv.id}
              className={`conversation-item ${conv.id === activeId ? 'active' : ''}`}
              onClick={() => onSelect(conv.id)}
              id={`conversation-${conv.id}`}
            >
              <span className="conversation-item-text">
                {conv.summary || `Chat ${conv.id.slice(0, 8)}…`}
              </span>
              <button
                className="delete-chat-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(conv.id);
                }}
                disabled={deletingId === conv.id}
                title="Delete Chat"
              >
                {deletingId === conv.id ? (
                  <span className="spinner" />
                ) : (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  </svg>
                )}
              </button>
            </div>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        <span className="sidebar-footer-dot" />
        <span>Online</span>
      </div>
    </aside>
    </>
  );
}
