import Groq from 'groq-sdk';
import type { KeySlot, GroqClientHandle } from '../types/index.js';

const DEFAULT_COOLDOWN_MS = 60_000; // 1 minute

export class KeyManager {
  private keys: KeySlot[];
  private currentIndex: number = 0;

  constructor(apiKeys: string[], private cooldownMs = DEFAULT_COOLDOWN_MS) {
    if (apiKeys.length === 0) {
      throw new Error('KeyManager requires at least one API key');
    }

    this.keys = apiKeys.map(key => ({
      key,
      client: new Groq({ apiKey: key }),
      isAvailable: true,
      lastUsed: 0,
    }));

    console.log(`[KeyManager] Initialized with ${this.keys.length} key(s)`);
  }

  /**
   * Returns the next available Groq client and its key identifier.
   * Rotates through available keys in round-robin fashion.
   */
  public getNextClient(): GroqClientHandle {
    // Try to find an available key starting from currentIndex
    for (let i = 0; i < this.keys.length; i++) {
      const index = (this.currentIndex + i) % this.keys.length;
      const slot = this.keys[index]!;

      if (slot.isAvailable) {
        this.currentIndex = (index + 1) % this.keys.length;
        slot.lastUsed = Date.now();

        return {
          client: slot.client,
          key: slot.key,
        };
      }
    }

    // All keys are cooling down — force-reset the oldest one
    console.warn('[KeyManager] All keys cooling down, force-resetting oldest');
    const oldest = this.keys.reduce((prev, curr) =>
      curr.lastUsed < prev.lastUsed ? curr : prev
    );
    oldest.isAvailable = true;

    return {
      client: oldest.client,
      key: oldest.key,
    };
  }

  /**
   * Marks a key as rate-limited and starts a cooldown timer.
   */
  public markAsRateLimited(key: string): void {
    const slot = this.keys.find(k => k.key === key);
    if (!slot) return;

    console.warn(`[KeyManager] Key ...${key.slice(-6)} rate-limited, cooling down for ${this.cooldownMs}ms`);

    slot.isAvailable = false;

    // Clear any existing timer
    if (slot.cooldownTimer) {
      clearTimeout(slot.cooldownTimer);
    }

    slot.cooldownTimer = setTimeout(() => {
      slot.isAvailable = true;
      console.log(`[KeyManager] Key ...${key.slice(-6)} available again`);
    }, this.cooldownMs);
  }

  /**
   * Returns the number of currently available keys.
   */
  public get availableCount(): number {
    return this.keys.filter(k => k.isAvailable).length;
  }
}
