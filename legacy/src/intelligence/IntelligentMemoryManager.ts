/**
 * IntelligentMemoryManager - 智能记忆管理器
 *
 * 整合所有智能模块，提供统一的记忆管理接口
 *
 * 核心功能：
 * 1. add() - 智能添加记忆（提取事实、实体、关系、去重、存储到三元存储）
 * 2. search() - 智能搜索（向量搜索 + 图搜索 + 结果合并）
 * 3. update() - 更新记忆
 * 4. delete() - 删除记忆
 * 5. cleanup() - 自动清理过期记忆
 * 6. searchGraph() - 图搜索（查询实体关系）
 *
 * 存储架构：
 * - SQLiteStore: 元数据存储（用户信息、标签、重要性等）
 * - QdrantStore: 向量存储（语义搜索、相似度匹配）
 * - Neo4jStore: 图存储（实体关系、图遍历）
 */

import { v4 as uuidv4 } from 'uuid';
import { Memory } from '../core/types';
import { FactExtractor } from './FactExtractor';
import { EntityExtractor } from './EntityExtractor';
import { RelationshipExtractor } from './RelationshipExtractor';
import { ConflictResolver } from './ConflictResolver';
import { DeduplicationEngine, DeduplicationResult } from './DeduplicationEngine';
import { LifecycleManager } from './LifecycleManager';
import { HistoryTracker } from './HistoryTracker';
import { VectorEngine } from '../vector/VectorEngine';
import {
  Fact,
  LLMProvider,
  MemoryOperation,
  AddMemoryResult,
  ChangeHistory,
  Entity,
  Relationship,
  ExtractedFact,
  EntityExtractionResult,
  RelationshipExtractionResult,
} from './types';
import { MemoryStore } from '../storage/MemoryStore';
import { IGraphStore } from '../storage/Neo4jStore';
import { ExpirationOptions, CleanupResult } from './LifecycleManager';
import { HistoryStore } from '../storage/HistoryStore';
import type {
  MemorySearchOptions,
  BuildContextResult,
  IntelligentVectorSearchResult,
  IntelligentVectorStore,
  AddMemoryOptions,
  Message,
  IntelligentMemoryManagerConfig,
  SearchResult,
} from './manager-types';
import { normalizeVectorResults, matchesSearchOptions, rankResult } from './helpers/ranking';
import { toChangeHistory } from './helpers/history-utils';
import { getScopedMemories } from './helpers/scoped-memories';
import {
  searchGraph,
  storeEntitiesAndRelationships,
  partialMatch,
} from './helpers/graph-utils';
import type { MemoryLogger } from './logger';
import { formatLoggerError } from './logger';
export type { GraphSearchResult } from './helpers/graph-utils';
export type {
  MemorySearchOptions,
  BuildContextResult,
  IntelligentVectorSearchResult,
  IntelligentVectorStore,
  AddMemoryOptions,
  Message,
  IntelligentMemoryManagerConfig,
  SearchResult,
} from './manager-types';

/**
 * 智能记忆管理器
 */
export class IntelligentMemoryManager {
  // 核心组件
  private llm: LLMProvider;
  private vectorEngine: VectorEngine;
  private metadataStore: MemoryStore;
  private vectorStore: IntelligentVectorStore;
  private graphStore?: IGraphStore;
  private logger?: MemoryLogger;

  // 智能处理模块
  private factExtractor: FactExtractor;
  private entityExtractor?: EntityExtractor;
  private relationshipExtractor?: RelationshipExtractor;
  private conflictResolver: ConflictResolver;
  private deduplicationEngine: DeduplicationEngine;
  private lifecycleManager: LifecycleManager;
  private historyTracker?: HistoryTracker;

  // 生命周期
  private autoCleanup: boolean;
  private cleanupInterval?: NodeJS.Timeout;

  constructor(config: IntelligentMemoryManagerConfig) {
    this.assertRequiredConfig(config);
    this.llm = config.llm;
    this.vectorEngine = config.vectorEngine;
    this.metadataStore = config.metadataStore;
    this.vectorStore = config.vectorStore;
    this.graphStore = config.graphStore;
    this.logger = config.logger;

    // 初始化智能模块
    this.factExtractor = config.factExtractor ?? new FactExtractor({
      llm: this.llm,
      logger: this.logger,
    });

    this.entityExtractor = config.entityExtractor;
    this.relationshipExtractor = config.relationshipExtractor;

    this.conflictResolver = config.conflictResolver ?? new ConflictResolver({
      llm: this.llm,
      enableLLMJudgment: true,
      logger: this.logger,
    });

    if (!config.deduplicationEngine) {
      this.deduplicationEngine = new DeduplicationEngine(
        { mode: 'llm', logger: this.logger },
        config.vectorEngine,
        config.llm
      );
    } else {
      this.deduplicationEngine = config.deduplicationEngine;
    }

    this.lifecycleManager = config.lifecycleManager ?? new LifecycleManager();
    this.historyTracker = config.historyTracker ?? (
      config.historyStore ? new HistoryTracker(config.historyStore) : undefined
    );
    this.autoCleanup = config.autoCleanup ?? false;

    // 启动自动清理
    if (this.autoCleanup) {
      const interval = config.cleanupInterval ?? 24 * 60 * 60 * 1000;
      this.startAutoCleanup(interval);
    }
  }

  /**
   * ============================================================
   * 核心方法：添加记忆
   * ============================================================
   *
   * 完整流程：
   * 第 1 步：提取事实（FactExtractor）
   * 第 2 步：提取实体（EntityExtractor）
   * 第 3 步：提取关系（RelationshipExtractor）
   * 第 4 步：LLM 去重（DeduplicationEngine）
   * 第 5 步：冲突检测与解决
   * 第 6 步：存储到 Qdrant + Neo4j + SQLite
   */
  async add(
    messages: string | Message | Message[],
    options: AddMemoryOptions = {}
  ): Promise<AddMemoryResult> {
    const operations: MemoryOperation[] = [];
    const summary = {
      added: 0,
      updated: 0,
      merged: 0,
      skipped: 0,
    };

    try {
      // ==========================================
      // 第 0 步：标准化输入
      // ==========================================
      const messageList = this.normalizeMessages(messages);
      const textContent = messageList.map((m) => m.content).join(' ');

      if (!textContent.trim()) {
        operations.push({
          action: 'SKIP',
          memory: 'Empty message',
          reason: 'Message content is empty',
        });
        summary.skipped++;
        return { operations, summary };
      }

      // ==========================================
      // 第 1 步：提取事实
      // ==========================================
      const extractionResults = await this.factExtractor.extractBatch(
        messageList.map((m) => m.content),
        { userId: options.userId }
      );

      const extractedFacts: ExtractedFact[] = extractionResults.flatMap((r) =>
        r.facts.map((f) => ({
          content: f.content,
          type: f.type,
          confidence: f.confidence || 0.8,
          category: f.category,
          importance: f.importance || 0.5,
        }))
      );

      // 转换为内部 Fact 格式
      const facts: Fact[] = extractionResults.flatMap((r) =>
        r.facts.map((f) => ({
          id: this.generateFactId(),
          content: f.content,
          type: f.type,
          confidence: f.confidence || 0.8,
          category: f.category,
          metadata: f.metadata,
        }))
      );

      if (facts.length === 0) {
        operations.push({
          action: 'SKIP',
          memory: textContent,
          reason: 'No valuable facts extracted from message',
        });
        summary.skipped++;
        return { operations, summary };
      }

      // ==========================================
      // 第 2 步：提取实体
      // ==========================================
      let entities: Entity[] = [];
      if (this.entityExtractor && !options.skipEntityExtraction) {
        try {
          const entityResult: EntityExtractionResult = await this.entityExtractor.extract(textContent);
          entities = entityResult.entities;
        } catch (error) {
          this.logger?.warn?.('Entity extraction failed during add().', {
            error: formatLoggerError(error),
          });
        }
      }

      // ==========================================
      // 第 3 步：提取关系
      // ==========================================
      let relationships: Relationship[] = [];
      if (this.relationshipExtractor && !options.skipRelationshipExtraction) {
        try {
          const relResult: RelationshipExtractionResult = await this.relationshipExtractor.extract(textContent);
          // 合并实体（关系提取器也会返回实体）
          entities = this.mergeEntities(entities, relResult.entities);
          relationships = relResult.relationships;
        } catch (error) {
          this.logger?.warn?.('Relationship extraction failed during add().', {
            error: formatLoggerError(error),
          });
        }
      }

      // ==========================================
      // 获取现有记忆（用于去重和冲突检测）
      // ==========================================
      const existingMemories = await getScopedMemories(
        this.metadataStore,
        options.userId,
        options.sessionId
      );

      // ==========================================
      // 第 4 步：LLM 去重
      // ==========================================
      // 将提取的事实合并为一条记忆内容
      const combinedContent = facts.map((f) => f.content).join('；');
      const tempMemory = await this.createMemoryObject(
        combinedContent,
        extractedFacts,
        options
      );

      if (!options.skipDedup) {
        const dedupResult = await this.deduplicationEngine.findDuplicates(
          tempMemory,
          existingMemories
        );

        if (dedupResult.isDuplicate && dedupResult.duplicates && dedupResult.duplicates.length > 0) {
          // 合并重复记忆
          const bestDuplicate = dedupResult.duplicates[0];
          const merged = this.deduplicationEngine.merge(dedupResult.duplicates);

          // 更新存储
          const existingBeforeMerge = await this.metadataStore.findById(merged.id);
          const mergedMemory = await this.metadataStore.update(merged.id, merged);
          if (mergedMemory.embedding) {
            await this.vectorStore.save(mergedMemory);
          }
          if (existingBeforeMerge && mergedMemory) {
            await this.historyTracker?.recordDedupMerge(
              mergedMemory.id,
              dedupResult.duplicates
                .map((duplicate) => duplicate.memory.id)
                .filter((id) => id !== mergedMemory.id),
              existingBeforeMerge,
              mergedMemory,
              'Merged duplicate memories during add()'
            );
          }

          operations.push({
            action: 'MERGE',
            memoryId: mergedMemory.id,
            memory: combinedContent,
            reason: `Merged with existing memory (similarity: ${bestDuplicate.similarity?.toFixed(2)}, type: ${bestDuplicate.type})`,
            metadata: {
              duplicateCount: dedupResult.duplicates.length,
              mergeStrategy: this.deduplicationEngine.getConfig().mergeStrategy,
            },
          });
          summary.merged++;

          // 如果有关联实体，也需要存储
          await storeEntitiesAndRelationships(
            this.graphStore,
            entities,
            relationships,
            options,
            merged.id,
            this.logger
          );

          return { operations, summary };
        }
      }

      // ==========================================
      // 第 5 步：冲突检测与解决
      // ==========================================
      for (let i = 0; i < facts.length; i++) {
        const fact = facts[i];

        if (!options.skipConflictCheck) {
          const conflictResult = await this.conflictResolver.detectConflicts(
            fact,
            existingMemories
          );

          if (conflictResult.hasConflict && conflictResult.conflicts.length > 0) {
            const conflict = conflictResult.conflicts[0];
            const resolution = await this.conflictResolver.resolve(conflict);

            if (resolution.action === 'REPLACE' && resolution.updatedMemory) {
              const beforeUpdate = conflict.existingMemory;
              // 更新现有记忆
              const updatedMemory = await this.metadataStore.update(
                resolution.updatedMemory.id,
                resolution.updatedMemory
              );
              if (updatedMemory.embedding) {
                await this.vectorStore.save(updatedMemory);
              }
              await this.historyTracker?.recordConflictResolution(
                updatedMemory.id,
                beforeUpdate,
                updatedMemory,
                conflict.type,
                resolution.reason
              );
              operations.push({
                action: 'UPDATE',
                memoryId: updatedMemory.id,
                memory: fact.content,
                reason: resolution.reason,
                oldValue: conflict.existingMemory.content,
                metadata: {
                  conflictType: conflict.type,
                  resolutionAction: resolution.action,
                },
              });
              summary.updated++;
              continue;
            } else if (resolution.action === 'KEEP_OLD') {
              operations.push({
                action: 'SKIP',
                memory: fact.content,
                reason: resolution.reason,
                metadata: {
                  conflictType: conflict.type,
                  resolutionAction: resolution.action,
                },
              });
              summary.skipped++;
              continue;
            }
          }
        }

        // ==========================================
        // 第 6 步：存储到三元存储
        // ==========================================
        // 计算重要性
        const importance = this.lifecycleManager.calculateImportance({
          ...tempMemory,
          content: fact.content,
        });

        const memoryToSave: Memory = {
          id: uuidv4(),
          content: fact.content,
          embedding: await this.vectorEngine.embed(fact.content),
          metadata: {
            userId: options.userId || 'default',
            chatId: options.sessionId || 'default',
            factType: fact.type,
            category: fact.category,
            confidence: fact.confidence,
            importance,
            source: 'user',
            timestamp: new Date(),
            ...options.metadata,
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 0,
          extractedFacts: [{ content: fact.content, type: fact.type, confidence: fact.confidence, category: fact.category as any, importance: fact.confidence }],
          importance,
        };

        // 6a. 存储到元数据存储（SQLite）
        await this.metadataStore.save(memoryToSave);

        // 6b. 存储到向量存储（Qdrant）
        if (this.vectorStore && memoryToSave.embedding) {
          await this.vectorStore.save(memoryToSave);
        }
        await this.historyTracker?.recordCreate(memoryToSave, 'New fact added');

        operations.push({
          action: 'ADD',
          memoryId: memoryToSave.id,
          memory: fact.content,
          reason: 'New fact added',
          metadata: {
            factType: fact.type,
            importance,
            confidence: fact.confidence,
            entityCount: entities.length,
            relationshipCount: relationships.length,
          },
        });
        summary.added++;
      }

      // ==========================================
      // 存储实体和关系到图数据库
      // ==========================================
      if (entities.length > 0) {
        const memoryId = operations.find((op) => op.action === 'ADD')?.memoryId;
        await storeEntitiesAndRelationships(
          this.graphStore,
          entities,
          relationships,
          options,
          memoryId,
          this.logger
        );
      }

      return { operations, summary };
    } catch (error) {
      this.logger?.error?.('Failed to add memory.', {
        error: formatLoggerError(error),
      });
      throw error;
    }
  }

  /**
   * ============================================================
   * 核心方法：搜索记忆
   * ============================================================
   *
   * 完整流程：
   * 第 1 步：向量搜索（Qdrant）
   * 第 2 步：图搜索（Neo4j）
   * 第 3 步：合并结果
   */
  async search(
    query: string,
    options: MemorySearchOptions = {}
  ): Promise<SearchResult[]> {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) {
      throw new Error('search() requires a non-empty query.');
    }

    try {
      const queryEmbedding = await this.vectorEngine.embed(normalizedQuery);
      const vectorResults = await this.vectorStore.searchByVector(queryEmbedding, {
        userId: options.userId,
        chatId: options.sessionId,
        limit: Math.max((options.limit ?? 10) * 3, 10),
        minImportance: options.minImportance,
      });
      const results = normalizeVectorResults(this.vectorEngine, queryEmbedding, vectorResults);
      const seenIds = new Set(results.map((result) => result.memory.id));

      // ==========================================
      // 第 2 步：图搜索（Neo4j）
      // ==========================================
      if (this.graphStore && options.includeGraph !== false) {
        try {
          // 从查询中提取实体名进行图搜索
          const graphResults = await searchGraph(
            this.graphStore,
            normalizedQuery,
            undefined,
            2,
            this.logger
          );

          for (const entity of graphResults.entities) {
            // 查找与该实体关联的记忆
            const relatedMemories = await getScopedMemories(
              this.metadataStore,
              options.userId,
              options.sessionId
            );

            // 简单匹配：查找包含实体名的记忆
            for (const memory of relatedMemories) {
              if (
                !seenIds.has(memory.id) &&
                (memory.content.includes(entity.name) ||
                  partialMatch(entity.name, memory.content))
              ) {
                results.push({
                  memory,
                  score: 0.55,
                  source: 'graph',
                  matchedEntities: [entity],
                  matchedRelationships: graphResults.relationships.filter(
                    (r: Relationship) => r.source === entity.id || r.target === entity.id
                  ),
                });
                seenIds.add(memory.id);
              }
            }
          }
        } catch (error) {
          this.logger?.warn?.('Graph search failed during recall.', {
            error: formatLoggerError(error),
          });
        }
      }

      // ==========================================
      // 后处理：过滤和排序
      // ==========================================
      const filteredResults = results.filter((result) =>
        matchesSearchOptions(result.memory, options)
      );

      // 相关性优先，重要性和时间作为次级信号
      filteredResults.sort((a, b) => {
        const scoreA = rankResult(a);
        const scoreB = rankResult(b);
        return scoreB - scoreA;
      });

      // 限制数量
      const limit = options.limit ?? 10;
      return filteredResults.slice(0, limit);
    } catch (error) {
      this.logger?.error?.('Search failed.', {
        error: formatLoggerError(error),
        query: normalizedQuery,
      });
      throw error;
    }
  }

  async buildContext(
    query: string,
    options: MemorySearchOptions = {}
  ): Promise<BuildContextResult> {
    const results = await this.search(query, options);
    const memories = results.map((result) => result.memory);

    const text = memories.length === 0
      ? 'No relevant long-term memory found for this user in the current Telegram session.'
      : [
          'Relevant long-term memory for this Telegram user:',
          ...memories.map((memory, index) => {
            const memoryType = memory.metadata.factType || memory.metadata.category || 'fact';
            const importance = (memory.metadata.importance ?? memory.importance ?? 0.5).toFixed(2);
            return `${index + 1}. [${memoryType}] ${memory.content} (importance=${importance})`;
          }),
        ].join('\n');

    return { text, memories };
  }

  /**
   * ============================================================
   * 核心方法：更新记忆
   * ============================================================
   */
  async update(
    memoryId: string,
    updates: Partial<Memory>
  ): Promise<Memory | null> {
    try {
      const existing = await this.metadataStore.findById(memoryId);
      if (!existing) {
        return null;
      }

      // 如果更新内容，重新生成嵌入
      if (updates.content) {
        updates.embedding = await this.vectorEngine.embed(updates.content);
        updates.updatedAt = new Date();
      }

      // 更新元数据存储
      const updated = await this.metadataStore.update(memoryId, updates);
      if (updated && updated.embedding) {
        await this.vectorStore.save(updated);
      }
      if (updated) {
        await this.historyTracker?.recordUpdate(
          memoryId,
          existing,
          updated,
          'Memory updated via IntelligentMemoryManager.update()'
        );
      }
      return updated;
    } catch (error) {
      this.logger?.error?.('Update failed.', {
        error: formatLoggerError(error),
        memoryId,
      });
      throw error;
    }
  }

  /**
   * ============================================================
   * 核心方法：删除记忆
   * ============================================================
   */
  async delete(memoryId: string): Promise<boolean> {
    try {
      const existing = await this.metadataStore.findById(memoryId);
      // 从所有存储中删除
      const deletedFromMetadata = await this.metadataStore.delete(memoryId);

      if (this.vectorStore) {
        await this.vectorStore.delete(memoryId);
      }

      // 从图数据库中删除关联的实体关系
      if (this.graphStore) {
        try {
          await this.graphStore.deleteNode(memoryId);
        } catch {
          // 节点可能不存在，忽略
        }
      }

      if (deletedFromMetadata && existing) {
        await this.historyTracker?.recordDelete(
          existing,
          'Memory deleted via IntelligentMemoryManager.delete()'
        );
      }

      return deletedFromMetadata;
    } catch (error) {
      this.logger?.error?.('Delete failed.', {
        error: formatLoggerError(error),
        memoryId,
      });
      throw error;
    }
  }

  /**
   * ============================================================
   * 核心方法：获取单个记忆
   * ============================================================
   */
  async get(memoryId: string): Promise<Memory | null> {
    try {
      const memory = await this.metadataStore.findById(memoryId);
      if (memory) {
        await this.lifecycleManager.trackAccess(memoryId);
      }
      return memory;
    } catch (error) {
      this.logger?.error?.('Get failed.', {
        error: formatLoggerError(error),
        memoryId,
      });
      throw error;
    }
  }

  /**
   * ============================================================
   * 核心方法：获取所有记忆
   * ============================================================
   */
  async getAll(options: MemorySearchOptions = {}): Promise<Memory[]> {
    try {
      const memories = await getScopedMemories(
        this.metadataStore,
        options.userId,
        options.sessionId
      );
      return memories.filter((memory) => matchesSearchOptions(memory, options));
    } catch (error) {
      this.logger?.error?.('GetAll failed.', {
        error: formatLoggerError(error),
      });
      throw error;
    }
  }

  /**
   * ============================================================
   * 核心方法：清理过期记忆
   * ============================================================
   */
  async cleanup(options?: ExpirationOptions): Promise<CleanupResult> {
    try {
      const allMemories = await getScopedMemories(this.metadataStore);

      return await this.lifecycleManager.cleanup(
        allMemories,
        options,
        async (memory) => {
          // 归档
          await this.metadataStore.update(memory.id, {
            metadata: {
              ...memory.metadata,
              archived: true,
              archivedAt: new Date(),
            },
          });
        },
        async (memory) => {
          // 删除
          await this.metadataStore.delete(memory.id);
          if (this.vectorStore) {
            await this.vectorStore.delete(memory.id);
          }
        }
      );
    } catch (error) {
      this.logger?.error?.('Cleanup failed.', {
        error: formatLoggerError(error),
      });
      throw error;
    }
  }

  /**
   * ============================================================
   * 核心方法：获取统计信息
   * ============================================================
   */
  async getStats(userId?: string): Promise<{
    total: number;
    byType: Record<string, number>;
    importanceDistribution: {
      high: number;
      medium: number;
      low: number;
      average: number;
    };
  }> {
    const memories = await getScopedMemories(this.metadataStore, userId);

    const byType: Record<string, number> = {};
    for (const memory of memories) {
      const type = (memory.metadata.factType as string) || 'unknown';
      byType[type] = (byType[type] || 0) + 1;
    }

    const importanceDistribution = this.lifecycleManager.getImportanceDistribution(memories);

    return {
      total: memories.length,
      byType,
      importanceDistribution,
    };
  }

  /**
   * ============================================================
   * 核心方法：查询两个实体之间的路径
   * ============================================================
   */
  async findPath(
    fromEntity: string,
    toEntity: string,
    maxDepth: number = 3
  ): Promise<Entity[]> {
    if (!this.graphStore) {
      return [];
    }

    try {
      const query = `
        MATCH path = shortestPath(
          (from)-[*1..${maxDepth}]-(to)
        )
        WHERE (from.name CONTAINS $fromEntity OR from.id CONTAINS $fromEntity)
          AND (to.name CONTAINS $toEntity OR to.id CONTAINS $toEntity)
        RETURN nodes(path) as nodes, labels(path) as pathLabels
        LIMIT 1
      `;

      const result = await this.graphStore.query(query, {
        fromEntity,
        toEntity,
      });

      if (result.records.length === 0) {
        return [];
      }

      const nodes: any[] = result.records[0].nodes || [];
      return nodes.map((node: any) => ({
        id: node.properties?.id || uuidv4(),
        type: (node.labels?.[0] || 'Entity') as Entity['type'],
        name: node.properties?.name || 'Unknown',
        properties: node.properties || {},
      }));
    } catch (error) {
      this.logger?.error?.('Path finding failed.', {
        error: formatLoggerError(error),
        fromEntity,
        toEntity,
      });
      return [];
    }
  }

  /**
   * ============================================================
   * 核心方法：获取实体的所有关系
   * ============================================================
   */
  async getEntityRelationships(entityName: string): Promise<Relationship[]> {
    const result = await searchGraph(this.graphStore, entityName, undefined, 1, this.logger);
    return result.relationships;
  }

  /**
   * ============================================================
   * 核心方法：销毁管理器
   * ============================================================
   */
  destroy(): void {
    this.stopAutoCleanup();
    this.lifecycleManager.clearAccessTracker();
  }

  /**
   * ============================================================
   * 核心方法：获取变更历史
   * ============================================================
   */
  async getHistory(memoryId: string): Promise<ChangeHistory[]> {
    if (!this.historyTracker) {
      throw new Error(
        `History tracking is not configured for memory ${memoryId}. Provide historyStore or historyTracker in IntelligentMemoryManagerConfig.`
      );
    }

    const history = await this.historyTracker.getHistory(memoryId);
    return history.map((record) => toChangeHistory(record));
  }

  // ============================================================
  // 私有辅助方法
  // ============================================================

  /**
   * 标准化消息输入
   */
  private normalizeMessages(messages: string | Message | Message[]): Message[] {
    if (typeof messages === 'string') {
      return [{ role: 'user', content: messages }];
    }
    if (Array.isArray(messages)) {
      return messages;
    }
    return [messages];
  }

  /**
   * 生成事实 ID
   */
  private generateFactId(): string {
    return `fact_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * 创建记忆对象
   */
  private async createMemoryObject(
    content: string,
    extractedFacts: ExtractedFact[],
    options: AddMemoryOptions
  ): Promise<Memory> {
    const embedding = await this.vectorEngine.embed(content);

    const now = new Date();

    return {
      id: uuidv4(),
      content,
      embedding,
      metadata: {
        userId: options.userId || 'default',
        chatId: options.sessionId || 'default',
        source: 'user',
        timestamp: now,
        ...options.metadata,
      },
      createdAt: now,
      updatedAt: now,
      accessCount: 0,
      extractedFacts,
    };
  }

  /**
   * 合并实体列表（去重）
   */
  private mergeEntities(existing: Entity[], newEntities: Entity[]): Entity[] {
    const merged = [...existing];
    for (const entity of newEntities) {
      if (!merged.some((e) => e.name === entity.name && e.type === entity.type)) {
        merged.push(entity);
      }
    }
    return merged;
  }

  /**
   * 启动自动清理
   */
  private startAutoCleanup(interval: number): void {
    this.cleanupInterval = setInterval(async () => {
      try {
        const result = await this.cleanup();
        this.logger?.info?.('Auto cleanup completed.', {
          deleted: result.deleted,
          archived: result.archived,
        });
      } catch (error) {
        this.logger?.error?.('Auto cleanup failed.', {
          error: formatLoggerError(error),
        });
      }
    }, interval);
  }

  /**
   * 停止自动清理
   */
  private stopAutoCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = undefined;
    }
  }

  private assertRequiredConfig(config: IntelligentMemoryManagerConfig): void {
    const missing: string[] = [];
    if (!config.llm) missing.push('llm');
    if (!config.vectorEngine) missing.push('vectorEngine');
    if (!config.vectorStore) missing.push('vectorStore');
    if (!config.metadataStore) missing.push('metadataStore');

    if (missing.length > 0) {
      throw new Error(
        `IntelligentMemoryManager requires explicit configuration for: ${missing.join(', ')}.`
      );
    }
  }
}
