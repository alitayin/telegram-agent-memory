/**
 * Qdrant Vector Store Implementation
 * Qdrant 向量数据库存储实现
 */

import { QdrantClient } from '@qdrant/js-client-rest';
import { Memory, SearchOptions } from '../core/types';
import { MemoryStore, QueryOptions, StoreStats } from './MemoryStore';
import type { MemoryLogger } from '../intelligence/logger';
import { formatLoggerError } from '../intelligence/logger';

/**
 * Qdrant Store Configuration
 */
export interface QdrantStoreConfig {
  url: string;
  apiKey?: string;
  collectionName: string;
  vectorSize?: number;
  distance?: 'Cosine' | 'Euclid' | 'Dot';
  timeout?: number;
  logger?: MemoryLogger;
}

/**
 * Qdrant Vector Store
 * 使用 Qdrant 作为向量数据库后端
 */
export class QdrantStore implements MemoryStore {
  private client: QdrantClient;
  private collectionName: string;
  private vectorSize: number;
  private distance: 'Cosine' | 'Euclid' | 'Dot';
  private inTransaction: boolean = false;
  private transactionBuffer: Array<() => Promise<void>> = [];
  private logger?: MemoryLogger;

  constructor(config: QdrantStoreConfig) {
    this.client = new QdrantClient({
      url: config.url,
      apiKey: config.apiKey,
      timeout: config.timeout || 30000,
    });
    this.collectionName = config.collectionName;
    this.vectorSize = config.vectorSize || 1536;
    this.distance = config.distance || 'Cosine';
    this.logger = config.logger;
  }

  /**
   * 初始化 collection
   */
  async initialize(): Promise<void> {
    try {
      const collections = await this.client.getCollections();
      const exists = collections.collections.some(
        (c) => c.name === this.collectionName
      );

      if (!exists) {
        await this.createCollection();
      }
    } catch (error) {
      throw new Error(`Failed to initialize Qdrant: ${error}`);
    }
  }

  /**
   * 创建 collection
   */
  async createCollection(): Promise<void> {
    await this.client.createCollection(this.collectionName, {
      vectors: {
        size: this.vectorSize,
        distance: this.distance,
      },
      optimizers_config: {
        default_segment_number: 2,
      },
      replication_factor: 1,
    });
  }

  /**
   * 保存记忆到 Qdrant
   */
  async save(memory: Memory): Promise<Memory> {
    const operation = async () => {
      if (!memory.embedding || memory.embedding.length === 0) {
        throw new Error('Memory must have an embedding vector');
      }

      const point = {
        id: memory.id,
        vector: memory.embedding,
        payload: {
          content: memory.content,
          userId: memory.metadata.userId,
          chatId: memory.metadata.chatId,
          messageId: memory.metadata.messageId,
          timestamp: memory.metadata.timestamp.toISOString(),
          tags: memory.metadata.tags || [],
          importance: memory.metadata.importance || 0,
          category: memory.metadata.category,
          source: memory.metadata.source,
          createdAt: memory.createdAt.toISOString(),
          updatedAt: memory.updatedAt.toISOString(),
          extractedFacts: memory.extractedFacts,
          accessCount: memory.accessCount || 0,
          lastAccessedAt: memory.lastAccessedAt?.toISOString(),
          expiresAt: memory.expiresAt?.toISOString(),
          level: memory.level,
          version: memory.version || 1,
        },
      };

      await this.client.upsert(this.collectionName, {
        wait: true,
        points: [point],
      });
    };

    if (this.inTransaction) {
      this.transactionBuffer.push(operation);
    } else {
      await operation();
    }

    return memory;
  }

  /**
   * 根据 ID 查找记忆
   */
  async findById(id: string): Promise<Memory | null> {
    try {
      const result = await this.client.retrieve(this.collectionName, {
        ids: [id],
        with_payload: true,
        with_vector: true,
      });

      if (result.length === 0) {
        return null;
      }

      return this.pointToMemory(result[0]);
    } catch (error) {
      return null;
    }
  }

  /**
   * 查找用户的所有记忆
   */
  async findByUser(userId: string, options?: QueryOptions): Promise<Memory[]> {
    return this.scrollWithFilter(
      { must: [{ key: 'userId', match: { value: userId } }] },
      options
    );
  }

  /**
   * 查找用户在特定群组的记忆
   */
  async findByUserAndGroup(
    userId: string,
    groupId: string,
    options?: QueryOptions
  ): Promise<Memory[]> {
    return this.scrollWithFilter(
      {
        must: [
          { key: 'userId', match: { value: userId } },
          { key: 'chatId', match: { value: groupId } },
        ],
      },
      options
    );
  }

  /**
   * 删除记忆
   */
  async delete(id: string): Promise<boolean> {
    const operation = async () => {
      await this.client.delete(this.collectionName, {
        wait: true,
        points: [id],
      });
    };

    if (this.inTransaction) {
      this.transactionBuffer.push(operation);
      return true;
    } else {
      await operation();
      return true;
    }
  }

  /**
   * 更新记忆
   */
  async update(id: string, updates: Partial<Memory>): Promise<Memory> {
    const existing = await this.findById(id);
    if (!existing) {
      throw new Error(`Memory with id ${id} not found`);
    }

    const updated = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };

    await this.save(updated);
    return updated;
  }

  /**
   * 向量搜索记忆
   */
  async search(options: SearchOptions): Promise<Memory[]> {
    const { query, userId, chatId, tags, category, limit = 10, minImportance } = options;

    if (!query) {
      return this.scrollWithFilter(this.buildFilter(options), { limit });
    }

    // 需要外部提供 query embedding
    throw new Error('Vector search requires query embedding. Use searchByVector instead.');
  }

  /**
   * 使用向量进行搜索
   */
  async searchByVector(
    vector: number[],
    options: SearchOptions = {}
  ): Promise<Memory[]> {
    const { userId, chatId, tags, category, limit = 10, minImportance } = options;

    const filter = this.buildFilter(options);

    const results = await this.client.search(this.collectionName, {
      vector,
      limit,
      filter: Object.keys(filter).length > 0 ? filter : undefined,
      with_payload: true,
      with_vector: true,
    });

    return results.map((result) => this.pointToMemory(result));
  }

  /**
   * 清空记忆
   */
  async clear(userId?: string): Promise<void> {
    if (userId) {
      await this.client.delete(this.collectionName, {
        wait: true,
        filter: {
          must: [{ key: 'userId', match: { value: userId } }],
        },
      });
    } else {
      await this.client.deleteCollection(this.collectionName);
      await this.createCollection();
    }
  }

  /**
   * 获取统计信息
   */
  async getStats(userId?: string): Promise<StoreStats> {
    const info = await this.client.getCollection(this.collectionName);

    let totalMemories = info.points_count || 0;

    if (userId) {
      const userMemories = await this.findByUser(userId);
      totalMemories = userMemories.length;
    }

    // Qdrant 不直接提供这些统计，需要通过 scroll 获取
    const allMemories = userId
      ? await this.findByUser(userId)
      : await this.scrollWithFilter({}, { limit: 1000 });

    const uniqueUsers = new Set(allMemories.map(m => m.metadata.userId));
    const uniqueGroups = new Set(allMemories.map(m => m.metadata.chatId));

    const timestamps = allMemories.map(m => m.createdAt.getTime());
    const oldestMemory = timestamps.length > 0 ? new Date(Math.min(...timestamps)) : undefined;
    const newestMemory = timestamps.length > 0 ? new Date(Math.max(...timestamps)) : undefined;

    return {
      totalMemories,
      totalUsers: uniqueUsers.size,
      totalGroups: uniqueGroups.size,
      oldestMemory,
      newestMemory,
      averageMemoriesPerUser: uniqueUsers.size > 0 ? totalMemories / uniqueUsers.size : 0,
    };
  }

  /**
   * 根据重要性查找记忆
   */
  async findByImportance(minImportance: number, options?: QueryOptions): Promise<Memory[]> {
    return this.scrollWithFilter(
      {
        must: [
          {
            key: 'importance',
            range: { gte: minImportance },
          },
        ],
      },
      options
    );
  }

  /**
   * 查找已过期的记忆
   */
  async findExpired(options?: QueryOptions): Promise<Memory[]> {
    const now = new Date().toISOString();
    return this.scrollWithFilter(
      {
        must: [
          {
            key: 'expiresAt',
            range: { lt: now },
          },
        ],
      },
      options
    );
  }

  /**
   * 根据层级查找记忆
   */
  async findByLevel(level: string, options?: QueryOptions): Promise<Memory[]> {
    return this.scrollWithFilter(
      { must: [{ key: 'level', match: { value: level } }] },
      options
    );
  }

  /**
   * 根据分类查找记忆
   */
  async findByCategory(category: string, options?: QueryOptions): Promise<Memory[]> {
    return this.scrollWithFilter(
      { must: [{ key: 'category', match: { value: category } }] },
      options
    );
  }

  /**
   * 批量更新记忆
   */
  async bulkUpdate(updates: Array<{ id: string; updates: Partial<Memory> }>): Promise<number> {
    let count = 0;
    for (const { id, updates: updateData } of updates) {
      try {
        await this.update(id, updateData);
        count++;
      } catch (error) {
        this.logger?.error?.('Failed to update memory in QdrantStore.bulkUpdate().', {
          memoryId: id,
          error: formatLoggerError(error),
        });
      }
    }
    return count;
  }

  /**
   * 批量删除记忆
   */
  async bulkDelete(ids: string[]): Promise<number> {
    await this.client.delete(this.collectionName, {
      wait: true,
      points: ids,
    });
    return ids.length;
  }

  /**
   * 开始事务
   */
  async beginTransaction(): Promise<void> {
    this.inTransaction = true;
    this.transactionBuffer = [];
  }

  /**
   * 提交事务
   */
  async commit(): Promise<void> {
    for (const operation of this.transactionBuffer) {
      await operation();
    }
    this.inTransaction = false;
    this.transactionBuffer = [];
  }

  /**
   * 回滚事务
   */
  async rollback(): Promise<void> {
    this.inTransaction = false;
    this.transactionBuffer = [];
  }

  /**
   * 构建过滤条件
   */
  private buildFilter(options: SearchOptions | QueryOptions): any {
    const conditions: any[] = [];

    if ('userId' in options && options.userId) {
      conditions.push({ key: 'userId', match: { value: options.userId } });
    }

    if ('chatId' in options && options.chatId) {
      conditions.push({ key: 'chatId', match: { value: options.chatId } });
    }

    if (options.category) {
      conditions.push({ key: 'category', match: { value: options.category } });
    }

    if (options.tags && options.tags.length > 0) {
      conditions.push({
        key: 'tags',
        match: { any: options.tags },
      });
    }

    if (options.minImportance !== undefined) {
      conditions.push({
        key: 'importance',
        range: { gte: options.minImportance },
      });
    }

    if (options.startDate) {
      conditions.push({
        key: 'timestamp',
        range: { gte: options.startDate.toISOString() },
      });
    }

    if (options.endDate) {
      conditions.push({
        key: 'timestamp',
        range: { lte: options.endDate.toISOString() },
      });
    }

    return conditions.length > 0 ? { must: conditions } : {};
  }

  /**
   * 使用 scroll 获取数据
   */
  private async scrollWithFilter(filter: any, options?: QueryOptions): Promise<Memory[]> {
    const limit = options?.limit || 100;
    const offset = options?.offset || 0;

    const result = await this.client.scroll(this.collectionName, {
      filter: Object.keys(filter).length > 0 ? filter : undefined,
      limit,
      offset,
      with_payload: true,
      with_vector: true,
    });

    return result.points.map((point) => this.pointToMemory(point));
  }

  /**
   * 将 Qdrant point 转换为 Memory 对象
   */
  private pointToMemory(point: any): Memory {
    const payload = point.payload;
    return {
      id: point.id,
      content: payload.content,
      embedding: point.vector,
      metadata: {
        userId: payload.userId,
        chatId: payload.chatId,
        messageId: payload.messageId,
        timestamp: new Date(payload.timestamp),
        tags: payload.tags || [],
        importance: payload.importance,
        category: payload.category,
        source: payload.source,
      },
      createdAt: new Date(payload.createdAt),
      updatedAt: new Date(payload.updatedAt),
      extractedFacts: payload.extractedFacts,
      accessCount: payload.accessCount,
      lastAccessedAt: payload.lastAccessedAt ? new Date(payload.lastAccessedAt) : undefined,
      expiresAt: payload.expiresAt ? new Date(payload.expiresAt) : undefined,
      level: payload.level,
      version: payload.version,
    };
  }
}
