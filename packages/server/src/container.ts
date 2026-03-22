import { ConversationRepository } from './database/repositories/conversation.repository.js';
import { MessageRepository } from './database/repositories/message.repository.js';
import { KeyManager } from './services/key-manager.service.js';
import { ChatService } from './services/chat.service.js';
import { FileProcessorService } from './services/file-processor.service.js';
import { getDatabase } from './database/connection.js';
import { config } from './config.js';

export interface AppDeps {
  conversationRepo: ConversationRepository;
  messageRepo: MessageRepository;
  keyManager: KeyManager;
  chatService: ChatService;
  fileProcessor: FileProcessorService;
}

let containerInstance: AppDeps | null = null;

export function getContainer(): AppDeps {
  if (!containerInstance) {
    const db = getDatabase();
    const conversationRepo = new ConversationRepository(db);
    const messageRepo = new MessageRepository(db);
    const keyManager = new KeyManager(config.groqApiKeys);
    const chatService = new ChatService(conversationRepo, messageRepo, keyManager);
    const fileProcessor = new FileProcessorService();

    containerInstance = {
      conversationRepo,
      messageRepo,
      keyManager,
      chatService,
      fileProcessor,
    };
  }
  return containerInstance;
}
