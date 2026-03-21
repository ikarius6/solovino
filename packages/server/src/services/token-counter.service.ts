import { estimateTokenCount } from 'tokenx';

/**
 * Token estimation using `tokenx` (approx. 96% accuracy of full tokenizer).
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return estimateTokenCount(text);
}

export function estimateMessagesTokens(
  messages: { role: string; content: string }[]
): number {
  return messages.reduce((sum, m) => {
    // ~4 tokens overhead per message (role, delimiters)
    return sum + estimateTokens(m.content) + 4;
  }, 0);
}
