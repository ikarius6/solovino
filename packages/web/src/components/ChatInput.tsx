import { useState, useRef, useCallback, useEffect } from 'react';
import { Icon } from './Icon';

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

interface ChatInputProps {
  onSend: (message: string, files?: File[]) => void;
  onCancel?: () => void;
  disabled: boolean;
  isStreaming?: boolean;
}

export function ChatInput({ onSend, onCancel, disabled, isStreaming }: ChatInputProps) {
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
        <button
          className="attach-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          title="Adjuntar archivos"
          type="button"
        >
          <Icon name="paperclip" size={18} />
        </button>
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
  );
}
