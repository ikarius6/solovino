import { extname } from 'node:path';
import { estimateTokens } from './token-counter.service.js';
import type { ProcessedFile } from '../types/index.js';

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.py', '.txt', '.md',
  '.html', '.css', '.json', '.xml', '.yaml', '.yml',
  '.csv', '.sql', '.sh', '.env', '.log', '.java',
  '.c', '.cpp', '.h', '.rs', '.go', '.rb', '.php',
  '.svelte', '.vue', '.toml', '.ini', '.cfg', '.conf',
]);

const DOCUMENT_EXTENSIONS = new Set(['.pdf', '.docx']);

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

const ALL_ALLOWED = new Set([...TEXT_EXTENSIONS, ...DOCUMENT_EXTENSIONS, ...IMAGE_EXTENSIONS]);

export class FileProcessorService {
  /**
   * Processes an array of multer files into extracted text with token counts.
   * Throws on unsupported extensions.
   */
  async processFiles(files: Express.Multer.File[]): Promise<ProcessedFile[]> {
    const results: ProcessedFile[] = [];

    for (const file of files) {
      const ext = extname(file.originalname).toLowerCase();

      if (!ALL_ALLOWED.has(ext)) {
        throw new Error(`Unsupported file type: ${ext} (${file.originalname})`);
      }

      if (IMAGE_EXTENSIONS.has(ext)) {
        const mime = IMAGE_MIME[ext] || 'image/png';
        const base64 = file.buffer.toString('base64');
        results.push({
          filename: file.originalname,
          content: `[Imagen: ${file.originalname}]`,
          tokens: 1,
          isImage: true,
          mimeType: mime,
          base64DataUrl: `data:${mime};base64,${base64}`,
        });
        continue;
      }

      let content: string;

      if (TEXT_EXTENSIONS.has(ext)) {
        content = file.buffer.toString('utf-8');
      } else if (ext === '.pdf') {
        content = await this.extractPdf(file.buffer);
      } else if (ext === '.docx') {
        content = await this.extractDocx(file.buffer);
      } else {
        throw new Error(`No handler for extension: ${ext}`);
      }

      // Trim excessive whitespace but preserve structure
      content = content.replace(/\r\n/g, '\n').replace(/\n{4,}/g, '\n\n\n');

      results.push({
        filename: file.originalname,
        content,
        tokens: estimateTokens(content),
      });
    }

    return results;
  }

  private async extractPdf(buffer: Buffer): Promise<string> {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const result = await parser.getText();
      return result.text;
    } finally {
      await parser.destroy().catch(() => {});
    }
  }

  private async extractDocx(buffer: Buffer): Promise<string> {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  /**
   * Returns the set of allowed file extensions for validation messages.
   */
  static getAllowedExtensions(): string[] {
    return [...ALL_ALLOWED].sort();
  }
}
