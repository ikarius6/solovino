import { Router } from 'express';
import { extname } from 'node:path';
import { FileProcessorService } from '../services/file-processor.service.js';
import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import type { AppDeps } from '../container.js';
import type { ChatRequest, CreateConversationRequest } from '../types/index.js';
import { config } from '../config.js';

export function createChatRouter(deps: AppDeps): Router {
  const router = Router();
  const { conversationRepo, messageRepo, chatService, fileProcessor } = deps;

  // Multer config: memory storage, max 10 files, 5MB each (images need more), 2MB total for text fields
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 5 * 1024 * 1024,  // 5 MB per file (images)
      files: 10,
      fieldSize: 1024 * 1024, // 1 MB for text fields
    },
    fileFilter: (_req, file, cb) => {
      const ext = extname(file.originalname).toLowerCase();
      const mime = file.mimetype;

      const allowedExtensions = new Set(FileProcessorService.getAllowedExtensions());

      if (!allowedExtensions.has(ext)) {
        return cb(new Error(`Extensión no permitida: ${ext}`));
      }

      // Basic MIME type validation
      const isTextMime = mime.startsWith('text/') || mime.includes('json') || mime.includes('xml') || mime.includes('yaml') || mime.includes('csv');
      const isImageMime = mime.startsWith('image/');
      const isDocMime = mime === 'application/pdf' || mime.includes('wordprocessingml');
      const isOctetStream = mime === 'application/octet-stream'; 

      if (isTextMime || isImageMime || isDocMime || isOctetStream) {
        if (
          mime === 'application/x-msdownload' ||
          mime === 'application/x-msdos-program' ||
          mime === 'application/x-executable' ||
          mime === 'application/x-mach-binary'
        ) {
          return cb(new Error('Archivos ejecutables no permitidos'));
        }
        cb(null, true);
      } else {
        cb(new Error(`MIME type no soportado: ${mime}`));
      }
    },
  });

  // Helper: extract and validate session ID (UUID v4 format)
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function getSessionId(req: Request): string | null {
    const raw = req.headers['x-session-id'];
    if (typeof raw !== 'string' || !UUID_RE.test(raw)) return null;
    return raw;
  }

  // Middleware: reject requests without a valid session ID
  router.use((req: Request, res: Response, next: NextFunction) => {
    const sessionId = getSessionId(req);
    if (!sessionId) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'A valid X-Session-Id header (UUID) is required',
        statusCode: 401,
      });
      return;
    }
    next();
  });

  // ─── POST /api/chat ─────────────────────────────────────────
  // Streams a chat response via Server-Sent Events (supports multipart file uploads)
  router.post('/chat', upload.array('files', 10), async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sessionId = getSessionId(req)!;
      const { conversationId, message, model } = req.body as ChatRequest;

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
      if (!existing || existing.session_id !== sessionId) {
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
      const stream = chatService.streamChat(conversationId, message, processedFiles, model);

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

  // ─── GET /api/models ───────────────────────────────────────
  // Proxies the Groq models list API and returns available models
  router.get('/models', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const apiKey = config.groqApiKeys[0];
      const response = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { 'Authorization': `Bearer ${apiKey}` },
      });

      if (!response.ok) {
        res.status(response.status).json({ error: 'Failed to fetch models from Groq' });
        return;
      }

      const data = await response.json() as { data: Array<{ id: string; owned_by: string; active: boolean; context_window: number }> };

      // Filter to chat models only and sort alphabetically
      const models = (data.data || [])
        .filter((m: any) => m.active !== false && m.context_window >= 131072)
        .map((m: any) => ({
          id: m.id,
          owned_by: m.owned_by,
          context_window: m.context_window,
        }))
        .sort((a: any, b: any) => a.id.localeCompare(b.id));

      res.json({ models, default: config.chatModel });
    } catch (error) {
      next(error);
    }
  });

  // ─── GET /api/conversations ─────────────────────────────────
  // Lists conversations for the current session
  router.get('/conversations', (req: Request, res: Response) => {
    const sessionId = getSessionId(req)!;
    const conversations = conversationRepo.listBySession(sessionId);
    res.json(conversations);
  });

  // ─── POST /api/conversations ────────────────────────────────
  // Creates a new conversation tagged with the session
  router.post('/conversations', (req: Request, res: Response) => {
    const sessionId = getSessionId(req)!;
    const { id } = (req.body || {}) as CreateConversationRequest;
    const conversationId = id || uuidv4();
    const conversation = conversationRepo.create(conversationId, sessionId);
    res.status(201).json(conversation);
  });

  // ─── GET /api/conversations/:id/messages ────────────────────
  // Gets message history for a conversation (session-scoped)
  router.get('/conversations/:id/messages', (req: Request, res: Response) => {
    const sessionId = getSessionId(req)!;
    const { id } = req.params;
    const conversation = conversationRepo.getById(id!);

    if (!conversation || conversation.session_id !== sessionId) {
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
    const sessionId = getSessionId(req)!;
    const { id } = req.params;
    const conversation = conversationRepo.getById(id!);

    if (!conversation || conversation.session_id !== sessionId) {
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
