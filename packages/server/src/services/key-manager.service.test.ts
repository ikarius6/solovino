import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock groq-sdk before importing KeyManager
vi.mock('groq-sdk', () => {
  return {
    default: class FakeGroq {
      constructor(public opts: { apiKey: string }) {}
    },
  };
});

import { KeyManager } from './key-manager.service.js';

describe('KeyManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── Constructor ───────────────────────────────────────────

  describe('constructor', () => {
    it('throws if no API keys are provided', () => {
      expect(() => new KeyManager([])).toThrow('at least one API key');
    });

    it('initialises with all keys available', () => {
      const km = new KeyManager(['k1', 'k2', 'k3']);
      expect(km.availableCount).toBe(3);
    });
  });

  // ─── Round-robin rotation ─────────────────────────────────

  describe('getNextClient', () => {
    it('returns a client and key on single-key setup', () => {
      const km = new KeyManager(['only-key']);
      const handle = km.getNextClient();

      expect(handle.key).toBe('only-key');
      expect(handle.client).toBeDefined();
    });

    it('rotates through keys in round-robin order', () => {
      const km = new KeyManager(['a', 'b', 'c']);

      expect(km.getNextClient().key).toBe('a');
      expect(km.getNextClient().key).toBe('b');
      expect(km.getNextClient().key).toBe('c');
      expect(km.getNextClient().key).toBe('a'); // wraps around
    });

    it('skips rate-limited keys', () => {
      const km = new KeyManager(['a', 'b', 'c']);

      km.getNextClient(); // consumes 'a', pointer → b
      km.markAsRateLimited('b');

      const handle = km.getNextClient();
      expect(handle.key).toBe('c'); // 'b' skipped
    });

    it('force-resets the oldest key when all are cooling down', () => {
      const km = new KeyManager(['a', 'b'], 60_000);

      // Use 'a' first so it has an older lastUsed
      km.getNextClient(); // 'a'
      vi.advanceTimersByTime(10);
      km.getNextClient(); // 'b'

      km.markAsRateLimited('a');
      km.markAsRateLimited('b');

      expect(km.availableCount).toBe(0);

      // Should force-reset the oldest (a)
      const handle = km.getNextClient();
      expect(handle.key).toBe('a');
    });
  });

  // ─── Cooldown behaviour ───────────────────────────────────

  describe('markAsRateLimited', () => {
    it('marks a key as unavailable', () => {
      const km = new KeyManager(['a', 'b']);
      km.markAsRateLimited('a');

      expect(km.availableCount).toBe(1);
    });

    it('restores the key after cooldown expires', () => {
      const km = new KeyManager(['a'], 500);

      km.markAsRateLimited('a');
      expect(km.availableCount).toBe(0);

      vi.advanceTimersByTime(499);
      expect(km.availableCount).toBe(0);

      vi.advanceTimersByTime(1);
      expect(km.availableCount).toBe(1);
    });

    it('resets the timer if marked again during cooldown', () => {
      const km = new KeyManager(['a'], 1000);

      km.markAsRateLimited('a');
      vi.advanceTimersByTime(800);
      expect(km.availableCount).toBe(0);

      // Re-mark — should restart the 1000 ms cooldown
      km.markAsRateLimited('a');
      vi.advanceTimersByTime(800);
      expect(km.availableCount).toBe(0);

      vi.advanceTimersByTime(200);
      expect(km.availableCount).toBe(1);
    });

    it('ignores unknown keys gracefully', () => {
      const km = new KeyManager(['a']);
      km.markAsRateLimited('nonexistent');
      expect(km.availableCount).toBe(1); // no effect
    });

    it('uses custom cooldown duration', () => {
      const km = new KeyManager(['x'], 200);

      km.markAsRateLimited('x');
      vi.advanceTimersByTime(199);
      expect(km.availableCount).toBe(0);

      vi.advanceTimersByTime(1);
      expect(km.availableCount).toBe(1);
    });
  });

  // ─── availableCount ───────────────────────────────────────

  describe('availableCount', () => {
    it('returns 0 when all keys are rate-limited', () => {
      const km = new KeyManager(['a', 'b']);
      km.markAsRateLimited('a');
      km.markAsRateLimited('b');
      expect(km.availableCount).toBe(0);
    });

    it('decrements and increments correctly across multiple keys', () => {
      const km = new KeyManager(['a', 'b', 'c'], 100);

      km.markAsRateLimited('a');
      expect(km.availableCount).toBe(2);

      km.markAsRateLimited('b');
      expect(km.availableCount).toBe(1);

      vi.advanceTimersByTime(100);
      expect(km.availableCount).toBe(3);
    });
  });
});
