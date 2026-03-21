import type { Conversation } from '../types';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  isCreating?: boolean;
  onDelete: (id: string) => void;
  deletingId?: string | null;
}

export function Sidebar({ conversations, activeId, onSelect, onNewChat, isCreating, onDelete, deletingId }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-logo">Solovino</span>
        <button className="new-chat-btn" onClick={onNewChat} disabled={isCreating} id="new-chat-button">
          {isCreating ? (
            <span className="spinner" />
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          )}
          {isCreating ? 'Creating...' : 'New'}
        </button>
      </div>
      <div className="conversation-list">
        {conversations.length === 0 ? (
          <div style={{ padding: '1rem', color: 'var(--text-muted)', fontSize: 'var(--text-sm)', textAlign: 'center' }}>
            No conversations yet
          </div>
        ) : (
          conversations.map(conv => (
            <div
              key={conv.id}
              className={`conversation-item ${conv.id === activeId ? 'active' : ''}`}
              onClick={() => onSelect(conv.id)}
              id={`conversation-${conv.id}`}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {conv.summary || `Chat ${conv.id.slice(0, 8)}...`}
              </span>
              <button
                className="delete-chat-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(conv.id);
                }}
                disabled={deletingId === conv.id}
                title="Delete Chat"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'inherit',
                  cursor: deletingId === conv.id ? 'not-allowed' : 'pointer',
                  padding: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  opacity: deletingId === conv.id ? 1 : 0.6,
                }}
                onMouseOver={(e) => { if (deletingId !== conv.id) e.currentTarget.style.opacity = '1'; }}
                onMouseOut={(e) => { if (deletingId !== conv.id) e.currentTarget.style.opacity = '0.6'; }}
              >
                {deletingId === conv.id ? (
                  <span className="spinner" style={{ width: 14, height: 14 }} />
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  </svg>
                )}
              </button>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
