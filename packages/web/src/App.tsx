import { useState, useEffect, useCallback, useRef } from 'react';
import { Sidebar } from './components/Sidebar';
import { ChatWindow } from './components/ChatWindow';
import { useStreamChat } from './hooks/useStreamChat';
import { useTheme } from './hooks/useTheme';
import { useTts } from './hooks/useTts';
import { fetchConversations, createConversation, fetchMessages, deleteConversation, fetchModels } from './api/chat';
import type { Conversation } from './types';
import type { GroqModel } from './api/chat';

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [isCreatingChat, setIsCreatingChat] = useState(false);
  const [deletingChatId, setDeletingChatId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [models, setModels] = useState<GroqModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('');

  const { theme, toggleTheme } = useTheme();
  const toggleSidebar = useCallback(() => setSidebarOpen(prev => !prev), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const { messages, status, searchStatus, error, sendMessage, cancelStream, setMessages } = useStreamChat();
  const { ttsAvailable, ttsStatus, activeTtsId, speak: ttsSpeak, stop: ttsStop } = useTts();

  // Load conversations on mount
  useEffect(() => {
    fetchConversations()
      .then(setConversations)
      .catch(console.error);
  }, []);

  // Load available models on mount
  useEffect(() => {
    fetchModels()
      .then(data => {
        setModels(data.models);
        setSelectedModel(data.default);
      })
      .catch(console.error);
  }, []);

  // Load messages when conversation changes
  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }

    fetchMessages(activeConversationId)
      .then(data => setMessages(data.messages || []))
      .catch(console.error);
  }, [activeConversationId, setMessages]);

  const handleNewChat = useCallback(async () => {
    if (isCreatingChat) return;
    setIsCreatingChat(true);
    try {
      const conv = await createConversation();
      setConversations(prev => [conv, ...prev]);
      setActiveConversationId(conv.id);
      setMessages([]);
    } catch (err) {
      console.error('Failed to create conversation:', err);
    } finally {
      setIsCreatingChat(false);
    }
  }, [setMessages, isCreatingChat]);

  const activeIdRef = useRef(activeConversationId);
  activeIdRef.current = activeConversationId;

  const handleSend = useCallback(async (content: string, files?: File[]) => {
    let conversationId = activeIdRef.current;

    // Auto-create conversation if none selected
    if (!conversationId) {
      try {
        const conv = await createConversation();
        setConversations(prev => [conv, ...prev]);
        setActiveConversationId(conv.id);
        activeIdRef.current = conv.id;
        conversationId = conv.id;
      } catch (err) {
        console.error('Failed to create conversation:', err);
        return;
      }
    }

    await sendMessage(conversationId!, content, files, selectedModel || undefined);

    // Refresh conversation list to update timestamps
    fetchConversations()
      .then(setConversations)
      .catch(console.error);
  }, [sendMessage, selectedModel]);

  const handleSelectConversation = useCallback((id: string) => {
    setActiveConversationId(id);
    closeSidebar();
  }, [closeSidebar]);

  const handleDeleteChat = useCallback(async (id: string) => {
    if (deletingChatId) return;
    setDeletingChatId(id);
    try {
      await deleteConversation(id);
      setConversations(prev => prev.filter(c => c.id !== id));
      if (activeIdRef.current === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
    } finally {
      setDeletingChatId(null);
    }
  }, [setMessages, deletingChatId]);

  return (
    <div className="app-layout">
      <Sidebar
        conversations={conversations}
        activeId={activeConversationId}
        onSelect={handleSelectConversation}
        onNewChat={handleNewChat}
        isCreating={isCreatingChat}
        onDelete={handleDeleteChat}
        deletingId={deletingChatId}
        isOpen={sidebarOpen}
        onClose={closeSidebar}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
      <ChatWindow
        messages={messages}
        isStreaming={status === 'streaming'}
        searchStatus={searchStatus}
        error={error}
        onCancel={cancelStream}
        onSend={handleSend}
        onToggleSidebar={toggleSidebar}
        ttsAvailable={ttsAvailable}
        ttsStatus={ttsStatus}
        activeTtsId={activeTtsId}
        onTtsSpeak={ttsSpeak}
        onTtsStop={ttsStop}
        models={models}
        selectedModel={selectedModel}
        onModelChange={setSelectedModel}
      />
    </div>
  );
}
