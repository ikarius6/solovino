import { useState, useEffect } from 'react';
import type { Conversation } from '../types';
import { checkHealth } from '../api/chat';
import { Icon } from './Icon';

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
            <Icon name="plus" size={12} />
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
                  <Icon name="trash" size={13} />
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
              <Icon name="sun" size={15} />
            ) : (
              <Icon name="moon" size={15} />
            )}
          </button>
        )}
      </div>
    </aside>
    </>
  );
}
