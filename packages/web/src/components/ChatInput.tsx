import { useState, useRef, useCallback, useEffect } from 'react';
import { Icon } from './Icon';
import type { GroqModel } from '../api/chat';

const ALLOWED_EXTENSIONS = [
  '.ts', '.tsx', '.js', '.jsx', '.py', '.txt', '.md',
  '.html', '.css', '.json', '.xml', '.yaml', '.yml',
  '.csv', '.sql', '.sh', '.env', '.log', '.java',
  '.c', '.cpp', '.h', '.rs', '.go', '.rb', '.php',
  '.svelte', '.vue', '.toml', '.ini', '.cfg', '.conf',
  '.pdf', '.docx',
  '.png', '.jpg', '.jpeg', '.gif', '.webp',
];

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];

const ACCEPT_STRING = ALLOWED_EXTENSIONS.join(',');
const MAX_FILES = 10;
const MAX_FILE_SIZE_TEXT = 512 * 1024;   // 500 KB for text/docs
const MAX_FILE_SIZE_IMAGE = 5 * 1024 * 1024; // 5 MB for images

function formatModelName(id: string): string {
  // "meta-llama/llama-4-scout-17b-16e-instruct" → "Llama 4 Scout"
  // "deepseek-r1-distill-llama-70b" → "DeepSeek R1 70B"
  const name = id.includes('/') ? id.split('/').pop()! : id;
  return name
    .replace(/-instruct$/, '')
    .replace(/-preview$/, '')
    .split('-')
    .filter(p => !/^\d+e$/.test(p)) // remove "16e" style parts
    .map(p => {
      if (/^\d+b$/i.test(p)) return p.toUpperCase(); // "70b" → "70B"
      if (/^\d/.test(p)) return p; // keep numbers as-is
      return p.charAt(0).toUpperCase() + p.slice(1); // capitalize first letter
    })
    .join(' ');
}

interface ChatInputProps {
  onSend: (message: string, files?: File[]) => void;
  onCancel?: () => void;
  disabled: boolean;
  isStreaming?: boolean;
  models?: GroqModel[];
  selectedModel?: string;
  onModelChange?: (model: string) => void;
}

export function ChatInput({ onSend, onCancel, disabled, isStreaming, models, selectedModel, onModelChange }: ChatInputProps) {
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modelPickerRef = useRef<HTMLDivElement>(null);

  const addFiles = useCallback((newFiles: FileList | File[]) => {
    const incoming = Array.from(newFiles).filter(f => {
      const ext = '.' + f.name.split('.').pop()?.toLowerCase();
      if (!ALLOWED_EXTENSIONS.includes(ext)) return false;
      const maxSize = IMAGE_EXTENSIONS.includes(ext) ? MAX_FILE_SIZE_IMAGE : MAX_FILE_SIZE_TEXT;
      if (f.size > maxSize) return false;
      return true;
    });
    setFiles(prev => {
      const combined = [...prev, ...incoming];
      return combined.slice(0, MAX_FILES);
    });
  }, []);

  // Recofus the input when it becomes enabled and streaming stops
  useEffect(() => {
    if (!disabled && !isStreaming && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [disabled, isStreaming]);

  // Close model picker on outside click
  useEffect(() => {
    if (!modelPickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (modelPickerRef.current && !modelPickerRef.current.contains(e.target as Node)) {
        setModelPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [modelPickerOpen]);

  const removeFile = useCallback((index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  }, []);

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || disabled) return;

    onSend(trimmed, files.length > 0 ? files : undefined);
    setInput('');
    setFiles([]);

    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [input, disabled, onSend, files]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);

    // Auto-resize textarea
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(e.target.files);
    }
  }, [addFiles]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files) {
      addFiles(e.dataTransfer.files);
    }
  }, [addFiles]);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          const ext = '.' + (file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1]);
          const named = new File([file], `clipboard-${Date.now()}${ext}`, { type: file.type });
          imageFiles.push(named);
        }
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      addFiles(imageFiles);
    }
  }, [addFiles]);

  const handleModelSelect = useCallback((modelId: string) => {
    onModelChange?.(modelId);
    setModelPickerOpen(false);
  }, [onModelChange]);

  return (
    <div
      className={`input-area ${dragOver ? 'drag-over' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {files.length > 0 && (
        <div className="file-chips">
          {files.map((f, i) => (
            <span key={`${f.name}-${i}`} className="file-chip">
              <Icon name="file" size={12} className="file-chip-icon" />
              <span className="file-chip-name">{f.name}</span>
              <button
                className="file-chip-remove"
                onClick={() => removeFile(i)}
                title="Eliminar archivo"
                type="button"
              >
                <Icon name="x" size={10} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="input-wrapper">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPT_STRING}
          onChange={handleFileChange}
          className="file-input-hidden"
          tabIndex={-1}
        />
        <textarea
          ref={textareaRef}
          className="chat-input"
          placeholder="Pregúntale a Solovino..."
          value={input}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={disabled}
          rows={1}
          id="chat-input"
        />
        <div className="input-toolbar">
          <div className="input-toolbar-left">
            <button
              className="attach-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled}
              title="Adjuntar archivos"
              type="button"
            >
              <Icon name="plus" size={18} />
            </button>
          </div>
          <div className="input-toolbar-right">
            {models && models.length > 0 && (
              <div className="model-picker" ref={modelPickerRef}>
                <button
                  className="model-picker-trigger"
                  onClick={() => setModelPickerOpen(prev => !prev)}
                  disabled={disabled}
                  type="button"
                  title={selectedModel || ''}
                >
                  <span className="model-picker-name">
                    {selectedModel ? formatModelName(selectedModel) : 'Modelo'}
                  </span>
                  <Icon name="chevron-down" size={14} className={`model-picker-chevron ${modelPickerOpen ? 'open' : ''}`} />
                </button>
                {modelPickerOpen && (
                  <div className="model-picker-dropdown">
                    {models.map((m) => (
                      <button
                        key={m.id}
                        className={`model-picker-option ${m.id === selectedModel ? 'active' : ''}`}
                        onClick={() => handleModelSelect(m.id)}
                        type="button"
                      >
                        <span className="model-picker-option-name">{formatModelName(m.id)}</span>
                        <span className="model-picker-option-id">{m.id}</span>
                        {m.id === selectedModel && <Icon name="check" size={14} className="model-picker-option-check" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {isStreaming && onCancel ? (
              <button
                className="cancel-btn"
                onClick={onCancel}
                title="Detener generación"
                type="button"
              >
                <Icon name="square" size={18} />
              </button>
            ) : (
              <button
                className="send-btn"
                onClick={handleSend}
                disabled={disabled || !input.trim()}
                title="Enviar mensaje"
                id="send-button"
              >
                <Icon name="send" size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
