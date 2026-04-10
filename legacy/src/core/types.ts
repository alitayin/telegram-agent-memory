/**
 * Core type definitions for Telegram Agent Memory System
 */

/**
 * Memory metadata for additional context
 */
export interface MemoryMetadata {
  userId: string;
  chatId: string;
  messageId?: string;
  timestamp: Date;
  tags?: string[];
  importance?: number; // 0-1 scale
  category?: string;
  source?: 'user' | 'agent' | 'system';
  type?: 'conversation' | 'preference' | 'fact' | 'event';
  [key: string]: any;
}

/**
 * Memory level for multi-level memory management
 */
export type MemoryLevel = 'user' | 'session' | 'agent';

/**
 * Fact types extracted from conversations
 */
export type FactType =
  | 'preference'      // User preferences: "喜欢咖啡"
  | 'fact'            // General facts: "在北京"
  | 'entity'          // Named entities: "名字是张三"
  | 'event'           // Events: "昨天开会"
  | 'relationship'    // Relationships: "John是我的同事"
  | 'procedural';     // How-to knowledge: "如何做某事"

/**
 * Fact categories for classification
 */
export type FactCategory =
  | 'location'        // Geographic information
  | 'food'            // Food preferences
  | 'beverage'        // Drink preferences
  | 'hobby'           // Hobbies and interests
  | 'work'            // Work-related
  | 'personal'        // Personal information
  | 'relationship'    // Social relationships
  | 'health'          // Health-related
  | 'other';          // Uncategorized

/**
 * Extracted fact from conversation
 */
export interface ExtractedFact {
  type: FactType;
  content: string;
  text?: string;
  category?: FactCategory;
  importance?: number;   // 0-1 score
  confidence?: number;   // 0-1 confidence level
  metadata?: Record<string, any>;
}

/**
 * Core memory interface
 */
export interface Memory {
  id: string;
  content: string;
  embedding?: number[];
  metadata: MemoryMetadata;
  createdAt: Date;
  updatedAt: Date;

  // New fields for intelligent memory system
  extractedFacts?: ExtractedFact[];
  importance?: number;
  accessCount?: number;
  lastAccessedAt?: Date;
  expiresAt?: Date;
  level?: MemoryLevel;
  version?: number;
}

/**
 * Search options for memory retrieval
 */
export interface SearchOptions {
  query?: string;
  userId?: string;
  chatId?: string;
  groupId?: string;
  tags?: string[];
  category?: string;
  startDate?: Date;
  endDate?: Date;
  dateRange?: { start: Date; end: Date };
  limit?: number;
  offset?: number;
  minScore?: number;
  minImportance?: number;
  memoryTypes?: Array<MemoryMetadata['type']>;
  sortBy?: 'relevance' | 'timestamp' | 'importance' | 'accessCount';
  sortOrder?: 'asc' | 'desc';
}

/**
 * Search result with relevance score
 */
export interface SearchResult {
  memory: Memory;
  score: number;
  reason?: string;
  relevance?: string;
}

/**
 * Context construction options
 */
export interface ContextOptions {
  groupId?: string;
  maxMemories?: number;
  includeRecent?: boolean;
  includeSummary?: boolean;
  timeWindow?: number;
}

/**
 * User interaction statistics
 */
export interface UserStats {
  totalMessages: number;
  totalMemories: number;
  firstInteraction: Date;
  lastInteraction: Date;
  averageMessageLength: number;
  topCategories: string[];
  topTags: string[];
}

/**
 * User context for personalized responses
 */
export interface UserContext {
  userId: string;
  chatId: string;
  groupId?: string;
  preferences?: Record<string, any>;
  stats: UserStats;
  recentMemories: Memory[];
  relevantMemories?: Memory[];
  summary?: UserSummary;
}

/**
 * User summary for quick context
 */
export interface UserSummary {
  userId: string;
  preferences?: string[];
  facts?: string[];
  recentTopics?: string[];
  conversationStyle?: string;
  shortSummary: string;
  keyTopics: string[];
  interests: string[];
  communicationStyle?: string;
  lastUpdated: Date;
}

/**
 * Vector store interface
 */
export interface VectorStore {
  add(id: string, embedding: number[], metadata?: any): Promise<void>;
  search(query: number[], limit: number): Promise<Array<{ id: string; score: number }>>;
  delete(id: string): Promise<void>;
  update(id: string, embedding: number[], metadata?: any): Promise<void>;
}

/**
 * Storage interface for persistence
 */
export interface StorageAdapter {
  save(memory: Memory): Promise<void>;
  get(id: string): Promise<Memory | null>;
  update(id: string, updates: Partial<Memory>): Promise<void>;
  delete(id: string): Promise<void>;
  search(options: SearchOptions): Promise<Memory[]>;
  clear(userId?: string): Promise<void>;
}

/**
 * Embedding provider interface
 */
export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
}

/**
 * Memory manager configuration
 */
export interface MemoryConfig {
  maxMemories?: number;
  defaultLimit?: number;
  autoSummarize?: boolean;
  summarizeThreshold?: number;
  embeddingProvider?: EmbeddingProvider;
  storageAdapter?: StorageAdapter;
  vectorStore?: VectorStore;
}

/**
 * Context window for conversation
 */
export interface ContextWindow {
  memories: Memory[];
  summary?: string;
  tokenCount?: number;
  maxTokens?: number;
}

/**
 * Memory filter function type
 */
export type MemoryFilter = (memory: Memory) => boolean;

/**
 * Memory scorer function type
 */
export type MemoryScorer = (memory: Memory, query?: string) => number;
