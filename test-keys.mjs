import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, '.env');

// Parse GROQ_API_KEYS from .env
const envContent = readFileSync(envPath, 'utf-8');
const match = envContent.match(/^GROQ_API_KEYS=(.+)$/m);
if (!match) {
  console.error('GROQ_API_KEYS not found in .env');
  process.exit(1);
}

const keys = match[1].split(',').map(k => k.trim()).filter(Boolean);
console.log(`Found ${keys.length} API key(s)\n`);

const DELAY_MS = 10_000;
const MODEL = 'llama-3.1-8b-instant'; // lightweight model for testing

async function testKey(key, index) {
  const masked = key.slice(0, 8) + '...' + key.slice(-4);
  console.log(`[${index + 1}/${keys.length}] Testing key: ${masked}`);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: 'Say "ok" and nothing else.' }],
        max_tokens: 5,
      }),
    });

    const data = await res.json();

    if (res.ok) {
      const reply = data.choices?.[0]?.message?.content?.trim();
      console.log(`  ✅ OK — response: "${reply}"\n`);
    } else {
      console.log(`  ❌ FAILED (${res.status}) — ${data.error?.message || JSON.stringify(data)}\n`);
    }
  } catch (err) {
    console.log(`  ❌ NETWORK ERROR — ${err.message}\n`);
  }
}

for (let i = 0; i < keys.length; i++) {
  await testKey(keys[i], i);
  if (i < keys.length - 1) {
    console.log(`  ⏳ Waiting ${DELAY_MS / 1000}s before next key...\n`);
    await new Promise(r => setTimeout(r, DELAY_MS));
  }
}

console.log('Done.');
