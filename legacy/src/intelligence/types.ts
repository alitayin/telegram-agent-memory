/**
 * Intelligence module type definitions
 */

import { Memory } from '../core/types';
import type { MemoryLogger } from './logger';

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
  category: FactCategory;
  importance: number;  // 0-1 score
  confidence?: number; // 0-1 confidence level
  metadata?: Record<string, any>;
}

/**
 * Extraction options
 */
export interface ExtractionOptions {
  userId?: string;
  sessionId?: string;
  language?: string;
  minImportance?: number;
  filterTrivial?: boolean;
}

/**
 * Extraction result
 */
export interface ExtractionResult {
  facts: ExtractedFact[];
  hasValue: boolean;
  originalMessage: string;
  processingTime?: number;
}

/**
 * LLM provider interface for fact extraction
 */
export interface LLMProvider {
  generate(prompt: string, options?: LLMOptions): Promise<string>;
}

/**
 * LLM generation options
 */
export interface LLMOptions {
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json_object';
  model?: string;
}

/**
 * Fact extractor configuration
 */
export interface FactExtractorConfig {
  llm?: LLMProvider;
  mockMode?: boolean;
  language?: string;
  minImportance?: number;
  enableBatch?: boolean;
  logger?: MemoryLogger;
}

/**
 * Fact (for conflict resolution)
 */
export interface Fact {
  id: string;
  content: string;
  type: FactType;
  confidence: number;  // 0-1
  category?: string;
  metadata?: Record<string, any>;
}

/**
 * Conflict types
 */
export type ConflictType =
  | 'direct'      // 直接冲突："在北京" vs "在上海"
  | 'temporal'    // 时间冲突：过时的信息
  | 'precision';  // 精度冲突："喜欢披萨" vs "喜欢意大利香肠披萨"

/**
 * Conflict between new fact and existing memory
 */
export interface Conflict {
  type: ConflictType;
  newFact: Fact;
  existingMemory: Memory;
  confidence: number;  // 冲突置信度 0-1
  reason?: string;
}

/**
 * Resolution actions
 */
export type ResolutionAction =
  | 'REPLACE'     // 用新的替换旧的
  | 'MERGE'       // 合并两者
  | 'KEEP_BOTH'   // 保留两者（标记时间）
  | 'KEEP_OLD'    // 保留旧的，忽略新的
  | 'ASK_USER';   // 询问用户

/**
 * Conflict resolution result
 */
export interface Resolution {
  action: ResolutionAction;
  updatedMemory?: Memory;
  reason: string;
  confidence?: number;
}

/**
 * Conflict resolver options
 */
export interface ConflictResolverOptions {
  llm?: LLMProvider;
  defaultStrategy?: ResolutionAction;
  confidenceThreshold?: number;  // 默认 0.8
  enableLLMJudgment?: boolean;   // 是否使用 LLM 辅助判断
  logger?: MemoryLogger;
}

/**
 * LLM generation options (alias for conflict resolution)
 */
export interface LLMGenerateOptions {
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json_object';
}

/**
 * Conflict detection result
 */
export interface ConflictDetectionResult {
  hasConflict: boolean;
  conflicts: Conflict[];
  suggestions?: string[];
}

/**
 * Change history record
 */
export interface ChangeHistory {
  id: string;
  memoryId: string;
  action: ResolutionAction;
  oldValue: string;
  newValue: string;
  reason: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

/**
 * Memory levels for multi-level memory system
 */
export enum MemoryLevel {
  USER = 'user',       // 用户级：跨会话持久化
  SESSION = 'session', // 会话级：单次对话
  AGENT = 'agent'      // Agent级：Bot自己的记忆
}

/**
 * Memory scope for multi-level operations
 */
export interface MemoryScope {
  level: MemoryLevel;
  userId?: string;
  sessionId?: string;
  agentId?: string;
}

/**
 * Options for adding memory to multi-level system
 */
export interface MultiLevelAddOptions extends MemoryScope {
  content: string;
  metadata?: Record<string, any>;
}

/**
 * Options for searching multi-level memory
 */
export interface MultiLevelSearchOptions {
  query: string;
  userId?: string;
  sessionId?: string;
  agentId?: string;
  levels?: MemoryLevel[];  // 指定查询的层级，默认全部
  limit?: number;
  minImportance?: number;
}

/**
 * Result of multi-level search
 */
export interface MultiLevelSearchResult {
  memory: Memory;
  level: MemoryLevel;
  score: number;
  reason?: string;
}

/**
 * Options for promoting/demoting memory between levels
 */
export interface MemoryTransferOptions {
  memoryId: string;
  fromLevel: MemoryLevel;
  toLevel: MemoryLevel;
  reason?: string;
}

/**
 * Statistics for a memory level
 */
export interface LevelStats {
  level: MemoryLevel;
  totalMemories: number;
  averageImportance: number;
  oldestMemory?: Date;
  newestMemory?: Date;
}

/**
 * Memory operation result
 */
export interface MemoryOperation {
  action: 'ADD' | 'UPDATE' | 'MERGE' | 'DELETE' | 'SKIP';
  memoryId?: string;
  memory: string;
  reason: string;
  oldValue?: string;
  metadata?: {
    factType?: string;
    importance?: number;
    confidence?: number;
    [key: string]: any;
  };
}

/**
 * Add memory result
 */
export interface AddMemoryResult {
  operations: MemoryOperation[];
  summary: {
    added: number;
    updated: number;
    merged: number;
    skipped: number;
  };
}

/**
 * Entity types for entity extraction
 */
export type EntityType =
  | 'Person'
  | 'Organization'
  | 'Location'
  | 'Event'
  | 'Product';

/**
 * Extracted entity from text
 */
export interface Entity {
  id: string;
  type: EntityType;
  name: string;
  properties: Record<string, any>;
}

/**
 * Relationship between entities
 */
export interface Relationship {
  id: string;
  type: string;  // 'WORKS_AT', 'LIVES_IN', 'KNOWS', etc.
  source: string;  // entity id or name
  target: string;  // entity id or name
  properties: Record<string, any>;
}

/**
 * Entity extraction result
 */
export interface EntityExtractionResult {
  entities: Entity[];
  text: string;
  processingTime?: number;
}

/**
 * Relationship extraction result
 */
export interface RelationshipExtractionResult {
  relationships: Relationship[];
  entities: Entity[];
  text: string;
  processingTime?: number;
}

/**
 * Entity extractor configuration
 */
export interface EntityExtractorConfig {
  llm?: LLMProvider;
  mockMode?: boolean;
  language?: string;
  logger?: MemoryLogger;
}

/**
 * Relationship extractor configuration
 */
export interface RelationshipExtractorConfig {
  llm?: LLMProvider;
  mockMode?: boolean;
  language?: string;
  logger?: MemoryLogger;
}
