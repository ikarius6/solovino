import { useState, useRef, useCallback, useEffect } from 'react';

export type TtsStatus = 'idle' | 'loading' | 'playing';

interface UseTtsReturn {
  ttsAvailable: boolean;
  ttsStatus: TtsStatus;
  activeTtsId: string | number | null;
  speak: (messageId: string | number, text: string) => void;
  stop: () => void;
}

/**
 * Strips markdown syntax from text for cleaner speech output.
 */
function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' code block ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/#{1,6}\s+/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*>\s+/gm, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .trim();
}

export function useTts(): UseTtsReturn {
  const [ttsAvailable, setTtsAvailable] = useState(false);
  const [ttsStatus, setTtsStatus] = useState<TtsStatus>('idle');
  const [activeTtsId, setActiveTtsId] = useState<string | number | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  // Check browser speechSynthesis availability on mount
  useEffect(() => {
    setTtsAvailable(typeof window !== 'undefined' && 'speechSynthesis' in window);
  }, []);

  const cleanup = useCallback(() => {
    if (utteranceRef.current) {
      window.speechSynthesis.cancel();
      utteranceRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    cleanup();
    setTtsStatus('idle');
    setActiveTtsId(null);
  }, [cleanup]);

  const speak = useCallback((messageId: string | number, text: string) => {
    // Toggle off if already playing this message
    if (activeTtsId === messageId && (ttsStatus === 'playing' || ttsStatus === 'loading')) {
      stop();
      return;
    }

    // Stop any current playback first
    cleanup();

    const clean = stripMarkdown(text);
    if (!clean) return;

    setTtsStatus('loading');
    setActiveTtsId(messageId);

    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'es-MX';
    utterance.rate = 1.0;
    utteranceRef.current = utterance;

    utterance.onstart = () => setTtsStatus('playing');
    utterance.onend = () => {
      setTtsStatus('idle');
      setActiveTtsId(null);
      utteranceRef.current = null;
    };
    utterance.onerror = (e) => {
      if (e.error === 'canceled') return;
      setTtsStatus('idle');
      setActiveTtsId(null);
      utteranceRef.current = null;
    };

    window.speechSynthesis.speak(utterance);
  }, [activeTtsId, ttsStatus, stop, cleanup]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  return { ttsAvailable, ttsStatus, activeTtsId, speak, stop };
}
