import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { getDatabase, closeDatabase } from './database/connection.js';
import { createChatRouter } from './routes/chat.routes.js';
import { getContainer } from './container.js';
import { errorHandler } from './middleware/error-handler.js';
import { rateLimiter } from './middleware/rate-limiter.js';

const app = express();

// ─── Middleware ───────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Rate limit the chat endpoint
app.use('/api/chat', rateLimiter(30, 60_000));

// ─── Routes ──────────────────────────────────────────────────
const container = getContainer();
app.use('/api', createChatRouter(container));

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ─── Error Handler ───────────────────────────────────────────
app.use(errorHandler);

// ─── Start ───────────────────────────────────────────────────
function start() {
  // Initialize database on startup
  getDatabase();

  app.listen(config.port, () => {
    console.log(`\n🐕 Solovino server running on http://localhost:${config.port}`);
    console.log(`   Health: http://localhost:${config.port}/health`);
    console.log(`   Chat:   POST http://localhost:${config.port}/api/chat\n`);
  });
}

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down...');
  closeDatabase();
  process.exit(0);
});

process.on('SIGTERM', () => {
  closeDatabase();
  process.exit(0);
});

start();
