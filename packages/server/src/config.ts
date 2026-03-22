import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from './types/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
process.loadEnvFile(resolve(__dirname, '../../../.env'));

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config: AppConfig = {
  port: parseInt(process.env['PORT'] || '3001', 10),
  dbPath: requireEnv('DB_PATH'),
  groqApiKeys: requireEnv('GROQ_API_KEYS').split(',').map(k => k.trim()).filter(Boolean),
  tokenThreshold: parseInt(process.env['TOKEN_THRESHOLD'] || '6000', 10),
  contextWindow: parseInt(process.env['CONTEXT_WINDOW'] || '8192', 10),
  compactionModel: process.env['COMPACTION_MODEL'] || 'llama3-8b-8192',
  chatModel: process.env['CHAT_MODEL'] || 'llama-3.3-70b-versatile',
  tavilyApiKey: process.env['TAVILY_API_KEY'] || '',
  serperApiKey: process.env['SERPER_API_KEY'] || '',
  pythonPath: process.env['PYTHON_PATH'] || 'python',
};

if (config.groqApiKeys.length === 0) {
  throw new Error('GROQ_API_KEYS must contain at least one API key');
}
