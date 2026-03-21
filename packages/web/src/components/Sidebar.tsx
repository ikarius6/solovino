import { useState, useEffect } from 'react';
import type { Conversation } from '../types';
import { checkHealth } from '../api/chat';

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
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
}

export function Sidebar({ conversations, activeId, onSelect, onNewChat, isCreating, onDelete, deletingId, isOpen, onClose, theme, onToggleTheme }: SidebarProps) {
  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    checkHealth().then(setIsOnline);
    const interval = setInterval(() => checkHealth().then(setIsOnline), 30_000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      {isOpen && <div className="sidebar-overlay" onClick={onClose} />}
      <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
      <div className="sidebar-header">
        <span className="sidebar-logo"><img src="/bot.svg" alt="Solovino" width="32" height="32" /> Solovino</span>
        <button className="new-chat-btn" onClick={onNewChat} disabled={isCreating} id="new-chat-button">
          {isCreating ? (
            <span className="spinner" />
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          )}
          {isCreating ? 'Creando...' : 'Nuevo'}
        </button>
      </div>

      <div className="sidebar-divider" />

      {conversations.length > 0 && (
        <div className="sidebar-label">Conversaciones</div>
      )}

      <div className="conversation-list">
        {conversations.length === 0 ? (
          <div className="empty-conversations">
            <span className="empty-conversations-icon">~</span>
            <span>No hay conversaciones aún</span>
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
                title="Eliminar Chat"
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
        <span className={`sidebar-footer-dot ${isOnline ? '' : 'offline'}`} />
        <span>{isOnline ? 'En línea' : 'Desconectado'}</span>
        {onToggleTheme && (
          <button className="theme-toggle-btn" onClick={onToggleTheme} title={`Cambiar a modo ${theme === 'dark' ? 'claro' : 'oscuro'}`}>
            {theme === 'dark' ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="5" />
                <line x1="12" y1="1" x2="12" y2="3" />
                <line x1="12" y1="21" x2="12" y2="23" />
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                <line x1="1" y1="12" x2="3" y2="12" />
                <line x1="21" y1="12" x2="23" y2="12" />
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>
        )}
      </div>
    </aside>
    </>
  );
}
