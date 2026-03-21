import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import { ChatService } from '../services/chat.service.js';
import { FileProcessorService } from '../services/file-processor.service.js';
import { ConversationRepository } from '../database/repositories/conversation.repository.js';
import { MessageRepository } from '../database/repositories/message.repository.js';
import { KeyManager } from '../services/key-manager.service.js';
import { getDatabase } from '../database/connection.js';
import { config } from '../config.js';
import type { ChatRequest, CreateConversationRequest } from '../types/index.js';

export function createChatRouter(): Router {
  const router = Router();

  // Initialize dependencies
  const db = getDatabase();
  const conversationRepo = new ConversationRepository(db);
  const messageRepo = new MessageRepository(db);
  const keyManager = new KeyManager(config.groqApiKeys);
  const chatService = new ChatService(conversationRepo, messageRepo, keyManager);
  const fileProcessor = new FileProcessorService();

  // Multer config: memory storage, max 10 files, 5MB each (images need more), 2MB total for text fields
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 5 * 1024 * 1024,  // 5 MB per file (images)
      files: 10,
      fieldSize: 1024 * 1024, // 1 MB for text fields
    },
  });

  // Helper: extract session ID from request header
  function getSessionId(req: Request): string {
    return (req.headers['x-session-id'] as string) || '';
  }

  // ─── POST /api/chat ─────────────────────────────────────────
  // Streams a chat response via Server-Sent Events (supports multipart file uploads)
  router.post('/chat', upload.array('files', 10), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sessionId = getSessionId(req);
      const { conversationId, message } = req.body as ChatRequest;

      if (!conversationId || !message) {
        res.status(400).json({
          error: 'Bad Request',
          message: 'conversationId and message are required',
          statusCode: 400,
        });
        return;
      }

      // Verify conversation belongs to this session
      const existing = conversationRepo.getById(conversationId);
      if (existing && existing.session_id !== sessionId) {
        res.status(403).json({
          error: 'Forbidden',
          message: 'This conversation does not belong to your session',
          statusCode: 403,
        });
        return;
      }

      // Process uploaded files (if any)
      const uploadedFiles = (req.files as Express.Multer.File[]) || [];
      const processedFiles = uploadedFiles.length > 0
        ? await fileProcessor.processFiles(uploadedFiles)
        : undefined;

      // Set SSE headers
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering
      res.flushHeaders();

      // Stream chunks as SSE events
      const stream = chatService.streamChat(conversationId, message, processedFiles);

      for await (const chunk of stream) {
        // Detect status events (e.g. "Buscando en internet...")
        try {
          const parsed = JSON.parse(chunk);
          if (parsed.type === 'status') {
            res.write(`data: ${JSON.stringify({ status: parsed.content })}\n\n`);
            continue;
          }
          if (parsed.type === 'sources') {
            res.write(`data: ${JSON.stringify({ sources: parsed.sources })}\n\n`);
            continue;
          }
        } catch {
          // Not JSON — regular text chunk
        }
        res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
      }

      // Signal end of stream
      res.write('data: [DONE]\n\n');
      res.end();

    } catch (error: any) {
      if (!res.headersSent) {
        next(error);
      } else {
        console.error('[Stream Error]', error.message || error);
        res.write(`data: ${JSON.stringify({ error: error.message || 'Stream error' })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }
  });

  // ─── GET /api/conversations ─────────────────────────────────
  // Lists conversations for the current session
  router.get('/conversations', (req: Request, res: Response) => {
    const sessionId = getSessionId(req);
    const conversations = sessionId
      ? conversationRepo.listBySession(sessionId)
      : conversationRepo.listAll();
    res.json(conversations);
  });

  // ─── POST /api/conversations ────────────────────────────────
  // Creates a new conversation tagged with the session
  router.post('/conversations', (req: Request, res: Response) => {
    const sessionId = getSessionId(req);
    const { id } = (req.body || {}) as CreateConversationRequest;
    const conversationId = id || uuidv4();
    const conversation = conversationRepo.create(conversationId, sessionId);
    res.status(201).json(conversation);
  });

  // ─── GET /api/conversations/:id/messages ────────────────────
  // Gets message history for a conversation (session-scoped)
  router.get('/conversations/:id/messages', (req: Request, res: Response) => {
    const sessionId = getSessionId(req);
    const { id } = req.params;
    const conversation = conversationRepo.getById(id!);

    if (!conversation || (sessionId && conversation.session_id !== sessionId)) {
      res.status(404).json({
        error: 'Not Found',
        message: `Conversation ${id} not found`,
        statusCode: 404,
      });
      return;
    }

    const messages = messageRepo.getByConversation(id!);
    res.json({ conversation, messages });
  });

  // ─── DELETE /api/conversations/:id ──────────────────────────
  // Deletes a conversation by ID (session-scoped)
  router.delete('/conversations/:id', (req: Request, res: Response) => {
    const sessionId = getSessionId(req);
    const { id } = req.params;
    const conversation = conversationRepo.getById(id!);

    if (!conversation || (sessionId && conversation.session_id !== sessionId)) {
      res.status(404).json({
        error: 'Not Found',
        message: `Conversation ${id} not found`,
        statusCode: 404,
      });
      return;
    }

    conversationRepo.delete(id!);
    res.status(204).send(); // No Content
  });

  return router;
}
