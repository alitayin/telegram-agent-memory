import { Memory } from '../core/types';
import { FactExtractor } from './FactExtractor';
import { EntityExtractor } from './EntityExtractor';
import { RelationshipExtractor } from './RelationshipExtractor';
import { ConflictResolver } from './ConflictResolver';
import { DeduplicationEngine } from './DeduplicationEngine';
import { LifecycleManager } from './LifecycleManager';
import { HistoryTracker } from './HistoryTracker';
import { VectorEngine } from '../vector/VectorEngine';
import { LLMProvider, Entity, Relationship } from './types';
import { MemoryStore } from '../storage/MemoryStore';
import { IGraphStore } from '../storage/Neo4jStore';
import { HistoryStore } from '../storage/HistoryStore';
import type { MemoryLogger } from './logger';

export interface MemorySearchOptions {
  userId?: string;
  sessionId?: string;
  agentId?: string;
  query?: string;
  limit?: number;
  minImportance?: number;
  factTypes?: string[];
  dateRange?: { start: Date; end: Date };
  includeGraph?: boolean;
}

export interface BuildContextResult {
  text: string;
  memories: Memory[];
}

export interface IntelligentVectorSearchResult {
  memory: Memory;
  score: number;
}

export interface IntelligentVectorStore {
  save(memory: Memory): Promise<unknown>;
  searchByVector(
    vector: number[],
    options: {
      userId?: string;
      chatId?: string;
      limit?: number;
      minImportance?: number;
    }
  ): Promise<Array<Memory | IntelligentVectorSearchResult>>;
  delete(id: string): Promise<unknown>;
}

export interface AddMemoryOptions {
  userId?: string;
  sessionId?: string;
  agentId?: string;
  metadata?: Record<string, any>;
  skipDedup?: boolean;
  skipConflictCheck?: boolean;
  skipEntityExtraction?: boolean;
  skipRelationshipExtraction?: boolean;
}

export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface IntelligentMemoryManagerConfig {
  llm: LLMProvider;
  vectorEngine: VectorEngine;
  metadataStore: MemoryStore;
  vectorStore: IntelligentVectorStore;
  logger?: MemoryLogger;
  graphStore?: IGraphStore;
  factExtractor?: FactExtractor;
  entityExtractor?: EntityExtractor;
  relationshipExtractor?: RelationshipExtractor;
  conflictResolver?: ConflictResolver;
  deduplicationEngine?: DeduplicationEngine;
  lifecycleManager?: LifecycleManager;
  historyStore?: HistoryStore;
  historyTracker?: HistoryTracker;
  autoCleanup?: boolean;
  cleanupInterval?: number;
}

export interface SearchResult {
  memory: Memory;
  score: number;
  source: 'vector' | 'graph';
  matchedEntities?: Entity[];
  matchedRelationships?: Relationship[];
}
