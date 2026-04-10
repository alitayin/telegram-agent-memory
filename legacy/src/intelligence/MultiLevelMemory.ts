/**
 * Multi-Level Memory System
 *
 * Implements a three-tier memory architecture:
 * - USER: Cross-session persistent user preferences and facts
 * - SESSION: Single conversation context
 * - AGENT: Bot's own knowledge shared across users
 */

import { Memory } from '../core/types';
import {
  MemoryLevel,
  MemoryScope,
  MultiLevelAddOptions,
  MultiLevelSearchOptions,
  MultiLevelSearchResult,
  MemoryTransferOptions,
  LevelStats
} from './types';

/**
 * Storage interface for multi-level memory
 */
interface MultiLevelStorage {
  save(memory: Memory, level: MemoryLevel, scope: MemoryScope): Promise<void>;
  get(id: string, level: MemoryLevel): Promise<Memory | null>;
  search(query: string, level: MemoryLevel, scope: MemoryScope, limit?: number): Promise<Memory[]>;
  delete(id: string, level: MemoryLevel): Promise<void>;
  getAll(level: MemoryLevel, scope: MemoryScope): Promise<Memory[]>;
  clear(level: MemoryLevel, scope: MemoryScope): Promise<void>;
}

/**
 * In-memory implementation of multi-level storage
 */
class InMemoryMultiLevelStorage implements MultiLevelStorage {
  private storage: Map<MemoryLevel, Map<string, Memory>> = new Map([
    [MemoryLevel.USER, new Map()],
    [MemoryLevel.SESSION, new Map()],
    [MemoryLevel.AGENT, new Map()]
  ]);

  async save(memory: Memory, level: MemoryLevel, scope: MemoryScope): Promise<void> {
    const levelStore = this.storage.get(level)!;
    const key = this.buildKey(memory.id, scope);
    levelStore.set(key, { ...memory });
  }

  async get(id: string, level: MemoryLevel): Promise<Memory | null> {
    const levelStore = this.storage.get(level)!;
    // Try to find by ID in any scope
    for (const [key, memory] of levelStore.entries()) {
      if (memory.id === id) {
        return { ...memory };
      }
    }
    return null;
  }

  async search(query: string, level: MemoryLevel, scope: MemoryScope, limit: number = 10): Promise<Memory[]> {
    const levelStore = this.storage.get(level)!;
    const results: Memory[] = [];
    const queryLower = query.toLowerCase();

    for (const [key, memory] of levelStore.entries()) {
      // For AGENT level, ignore userId in scope matching
      if (level === MemoryLevel.AGENT) {
        if (scope.agentId && !key.includes(`agent:${scope.agentId}`)) continue;
      } else {
        if (!this.matchesScope(key, scope)) continue;
      }

      if (memory.content.toLowerCase().includes(queryLower)) {
        results.push({ ...memory });
      }
    }

    return results.slice(0, limit);
  }

  async delete(id: string, level: MemoryLevel): Promise<void> {
    const levelStore = this.storage.get(level)!;
    for (const [key, memory] of levelStore.entries()) {
      if (memory.id === id) {
        levelStore.delete(key);
        return;
      }
    }
  }

  async getAll(level: MemoryLevel, scope: MemoryScope): Promise<Memory[]> {
    const levelStore = this.storage.get(level)!;
    const results: Memory[] = [];

    for (const [key, memory] of levelStore.entries()) {
      if (this.matchesScope(key, scope)) {
        results.push({ ...memory });
      }
    }

    return results;
  }

  async clear(level: MemoryLevel, scope: MemoryScope): Promise<void> {
    const levelStore = this.storage.get(level)!;
    const keysToDelete: string[] = [];

    for (const [key] of levelStore.entries()) {
      if (this.matchesScope(key, scope)) {
        keysToDelete.push(key);
      }
    }

    keysToDelete.forEach(key => levelStore.delete(key));
  }

  private buildKey(id: string, scope: MemoryScope): string {
    const parts = [id];
    if (scope.userId) parts.push(`user:${scope.userId}`);
    if (scope.sessionId) parts.push(`session:${scope.sessionId}`);
    if (scope.agentId) parts.push(`agent:${scope.agentId}`);
    return parts.join('|');
  }

  private matchesScope(key: string, scope: MemoryScope): boolean {
    // Determine the level from the key itself
    const keyHasUser = key.includes('user:');
    const keyHasSession = key.includes('session:');
    const keyHasAgent = key.includes('agent:');

    // Infer the key's level from its structure
    const keyLevel = keyHasAgent ? MemoryLevel.AGENT :
                     (keyHasUser && keyHasSession) ? MemoryLevel.SESSION :
                     keyHasUser ? MemoryLevel.USER : MemoryLevel.USER;

    // If scope.level is specified, the key's level must match
    if (scope.level !== undefined && keyLevel !== scope.level) {
      return false;
    }

    // For USER level keys, only check userId (no sessionId or agentId in key)
    if (keyLevel === MemoryLevel.USER) {
      if (scope.userId && !key.includes(`user:${scope.userId}`)) return false;
      return true;
    }

    // For SESSION level keys, check userId and sessionId
    if (keyLevel === MemoryLevel.SESSION) {
      if (scope.userId && !key.includes(`user:${scope.userId}`)) return false;
      if (scope.sessionId && !key.includes(`session:${scope.sessionId}`)) return false;
      return true;
    }

    // For AGENT level keys, only check agentId
    if (keyLevel === MemoryLevel.AGENT) {
      if (scope.agentId && !key.includes(`agent:${scope.agentId}`)) return false;
      return true;
    }

    return true;
  }
}

/**
 * Multi-Level Memory Manager
 */
export class MultiLevelMemory {
  private storage: MultiLevelStorage;

  constructor(storage?: MultiLevelStorage) {
    this.storage = storage || new InMemoryMultiLevelStorage();
  }

  /**
   * Add a memory to a specific level
   */
  async add(options: MultiLevelAddOptions): Promise<Memory> {
    const memory: Memory = {
      id: this.generateId(),
      content: options.content,
      metadata: {
        userId: options.userId || '',
        chatId: options.sessionId || '',
        timestamp: new Date(),
        importance: 0.5,
        source: 'user',
        level: options.level,
        ...options.metadata
      },
      createdAt: new Date(),
      updatedAt: new Date(),
      accessCount: 0
    };

    await this.storage.save(memory, options.level, {
      level: options.level,
      userId: options.userId,
      sessionId: options.sessionId,
      agentId: options.agentId
    });

    return memory;
  }

  /**
   * Search across multiple memory levels
   */
  async search(options: MultiLevelSearchOptions): Promise<MultiLevelSearchResult[]> {
    const levels = options.levels || [MemoryLevel.SESSION, MemoryLevel.USER, MemoryLevel.AGENT];
    const results: MultiLevelSearchResult[] = [];

    // Search each level with priority: SESSION > USER > AGENT
    for (const level of levels) {
      const scope: MemoryScope = {
        level,
        userId: options.userId,
        sessionId: options.sessionId,
        agentId: options.agentId
      };

      const memories = await this.storage.search(
        options.query,
        level,
        scope,
        options.limit
      );

      for (const memory of memories) {
        // Filter by importance if specified
        if (options.minImportance &&
            (memory.metadata.importance || 0) < options.minImportance) {
          continue;
        }

        results.push({
          memory,
          level,
          score: this.calculateScore(memory, options.query, level),
          reason: `Found in ${level} level`
        });
      }
    }

    // Sort by score and apply limit
    results.sort((a, b) => b.score - a.score);

    if (options.limit) {
      return results.slice(0, options.limit);
    }

    return results;
  }

  /**
   * Get a specific memory by ID from a level
   */
  async get(id: string, level: MemoryLevel): Promise<Memory | null> {
    return this.storage.get(id, level);
  }

  /**
   * Update a memory
   */
  async update(id: string, level: MemoryLevel, updates: Partial<Memory>): Promise<void> {
    const memory = await this.storage.get(id, level);
    if (!memory) {
      throw new Error(`Memory ${id} not found in ${level} level`);
    }

    // Small delay to ensure updatedAt is different
    await new Promise(resolve => setTimeout(resolve, 10));

    const updatedMemory: Memory = {
      ...memory,
      ...updates,
      updatedAt: new Date()
    };

    await this.storage.save(updatedMemory, level, {
      level,
      userId: memory.metadata.userId,
      sessionId: memory.metadata.chatId,
      agentId: memory.metadata.agentId
    });
  }

  /**
   * Delete a memory from a specific level
   */
  async delete(id: string, level: MemoryLevel): Promise<void> {
    await this.storage.delete(id, level);
  }

  /**
   * Transfer memory between levels (promote/demote)
   */
  async transfer(options: MemoryTransferOptions): Promise<Memory> {
    const memory = await this.storage.get(options.memoryId, options.fromLevel);
    if (!memory) {
      throw new Error(`Memory ${options.memoryId} not found in ${options.fromLevel} level`);
    }

    // Delete from source level
    await this.storage.delete(options.memoryId, options.fromLevel);

    // Add to target level with updated metadata
    const transferredMemory: Memory = {
      ...memory,
      metadata: {
        ...memory.metadata,
        level: options.toLevel,
        transferReason: options.reason,
        transferredAt: new Date(),
        previousLevel: options.fromLevel
      },
      updatedAt: new Date()
    };

    await this.storage.save(transferredMemory, options.toLevel, {
      level: options.toLevel,
      userId: memory.metadata.userId,
      sessionId: memory.metadata.chatId,
      agentId: memory.metadata.agentId
    });

    return transferredMemory;
  }

  /**
   * Get all memories from a specific level and scope
   */
  async getAll(level: MemoryLevel, scope: MemoryScope): Promise<Memory[]> {
    return this.storage.getAll(level, scope);
  }

  /**
   * Clear all memories from a specific level and scope
   */
  async clear(level: MemoryLevel, scope: MemoryScope): Promise<void> {
    await this.storage.clear(level, scope);
  }

  /**
   * Get statistics for a memory level
   */
  async getStats(level: MemoryLevel, scope: MemoryScope): Promise<LevelStats> {
    const memories = await this.storage.getAll(level, scope);

    if (memories.length === 0) {
      return {
        level,
        totalMemories: 0,
        averageImportance: 0
      };
    }

    const totalImportance = memories.reduce(
      (sum, m) => sum + (m.metadata.importance || 0),
      0
    );

    const dates = memories.map(m => m.createdAt).sort((a, b) => a.getTime() - b.getTime());

    return {
      level,
      totalMemories: memories.length,
      averageImportance: totalImportance / memories.length,
      oldestMemory: dates[0],
      newestMemory: dates[dates.length - 1]
    };
  }

  /**
   * Calculate relevance score for a memory
   */
  private calculateScore(memory: Memory, query: string, level: MemoryLevel): number {
    let score = 0;

    // Base score from content match
    const contentLower = memory.content.toLowerCase();
    const queryLower = query.toLowerCase();

    if (contentLower.includes(queryLower)) {
      score += 0.5;
    }

    // Importance factor
    score += (memory.metadata.importance || 0) * 0.3;

    // Level priority (SESSION > USER > AGENT)
    const levelBonus = {
      [MemoryLevel.SESSION]: 0.2,
      [MemoryLevel.USER]: 0.15,
      [MemoryLevel.AGENT]: 0.1
    };
    score += levelBonus[level];

    // Recency factor
    const daysSinceUpdate = (Date.now() - memory.updatedAt.getTime()) / (1000 * 60 * 60 * 24);
    const recencyScore = Math.exp(-daysSinceUpdate / 30) * 0.1;
    score += recencyScore;

    return Math.min(score, 1.0);
  }

  /**
   * Generate a unique ID
   */
  private generateId(): string {
    return `mem_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
