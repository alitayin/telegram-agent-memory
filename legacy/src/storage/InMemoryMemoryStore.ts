/**
 * In-Memory Memory Store
 * 基于内存的 MemoryStore 实现，用于开发、测试和无持久化需求场景
 */

import { Memory, SearchOptions } from '../core/types';
import { QueryOptions, StoreStats } from './MemoryStore';
import { v4 as uuidv4 } from 'uuid';

/**
 * 内存中的记忆存储实现
 */
export class InMemoryMemoryStore {
  private memories: Map<string, Memory> = new Map();

  /**
   * 保存一条记忆
   */
  async save(memory: Memory): Promise<Memory> {
    const toSave = {
      ...memory,
      id: memory.id || uuidv4(),
      createdAt: memory.createdAt || new Date(),
      updatedAt: new Date(),
    };
    this.memories.set(toSave.id, toSave);
    return toSave;
  }

  /**
   * 根据 ID 查找记忆
   */
  async findById(id: string): Promise<Memory | null> {
    return this.memories.get(id) || null;
  }

  /**
   * 查找用户的所有记忆
   */
  async findByUser(userId: string, options?: QueryOptions): Promise<Memory[]> {
    let results = Array.from(this.memories.values())
      .filter((m) => m.metadata?.userId === userId);

    if (options?.category) {
      results = results.filter((m) => m.metadata?.type === options.category);
    }
    if (options?.tags && options.tags.length > 0) {
      results = results.filter((m) =>
        options.tags!.some((tag) => m.metadata?.tags?.includes(tag))
      );
    }
    if (options?.minImportance !== undefined) {
      results = results.filter(
        (m) => (m.metadata?.importance ?? m.importance ?? 0) >= options.minImportance!
      );
    }
    if (options?.startDate) {
      results = results.filter((m) => m.createdAt >= options.startDate!);
    }
    if (options?.endDate) {
      results = results.filter((m) => m.createdAt <= options.endDate!);
    }

    // 排序
    const sortBy = options?.sortBy || 'createdAt';
    const sortOrder = options?.sortOrder || 'desc';
    results.sort((a, b) => {
      const aVal = (a as any)[sortBy] ?? (a.metadata as any)?.[sortBy] ?? 0;
      const bVal = (b as any)[sortBy] ?? (b.metadata as any)?.[sortBy] ?? 0;
      const aNum = aVal instanceof Date ? aVal.getTime() : Number(aVal);
      const bNum = bVal instanceof Date ? bVal.getTime() : Number(bVal);
      return sortOrder === 'asc' ? aNum - bNum : bNum - aNum;
    });

    // 分页
    const offset = options?.offset || 0;
    const limit = options?.limit || results.length;
    return results.slice(offset, offset + limit);
  }

  /**
   * 查找用户在特定群组的记忆
   */
  async findByUserAndGroup(
    userId: string,
    groupId: string,
    options?: QueryOptions
  ): Promise<Memory[]> {
    let results = Array.from(this.memories.values()).filter(
      (m) =>
        m.metadata?.userId === userId &&
        m.metadata?.chatId === groupId
    );

    if (options?.category) {
      results = results.filter((m) => m.metadata?.type === options.category);
    }
    if (options?.tags && options.tags.length > 0) {
      results = results.filter((m) =>
        options.tags!.some((tag) => m.metadata?.tags?.includes(tag))
      );
    }
    if (options?.minImportance !== undefined) {
      results = results.filter(
        (m) => (m.metadata?.importance ?? m.importance ?? 0) >= options.minImportance!
      );
    }

    const sortBy = options?.sortBy || 'createdAt';
    const sortOrder = options?.sortOrder || 'desc';
    results.sort((a, b) => {
      const aVal = (a as any)[sortBy] ?? 0;
      const bVal = (b as any)[sortBy] ?? 0;
      const aNum = aVal instanceof Date ? aVal.getTime() : Number(aVal);
      const bNum = bVal instanceof Date ? bVal.getTime() : Number(bVal);
      return sortOrder === 'asc' ? aNum - bNum : bNum - aNum;
    });

    const offset = options?.offset || 0;
    const limit = options?.limit || results.length;
    return results.slice(offset, offset + limit);
  }

  /**
   * 搜索记忆（文本匹配）
   */
  async search(options: SearchOptions): Promise<Memory[]> {
    let results = Array.from(this.memories.values());

    if (options.userId) {
      results = results.filter((m) => m.metadata?.userId === options.userId);
    }
    if (options.query) {
      const queryLower = options.query.toLowerCase();
      results = results.filter((m) =>
        m.content.toLowerCase().includes(queryLower)
      );
    }
    if (options.minImportance !== undefined) {
      results = results.filter(
        (m) => (m.metadata?.importance ?? m.importance ?? 0) >= options.minImportance!
      );
    }
    if (options.limit) {
      results = results.slice(0, options.limit);
    }

    return results;
  }

  /**
   * 更新记忆
   */
  async update(id: string, updates: Partial<Memory>): Promise<Memory | null> {
    const existing = this.memories.get(id);
    if (!existing) return null;

    const updated: Memory = {
      ...existing,
      ...updates,
      id, // 确保 ID 不变
      updatedAt: new Date(),
    };
    this.memories.set(id, updated);
    return updated;
  }

  /**
   * 删除记忆
   */
  async delete(id: string): Promise<boolean> {
    return this.memories.delete(id);
  }

  /**
   * 获取统计信息
   */
  async getStats(): Promise<StoreStats> {
    const memories = Array.from(this.memories.values());
    const userIds = new Set(memories.map((memory) => memory.metadata.userId));
    const groupIds = new Set(memories.map((memory) => memory.metadata.chatId));
    return {
      totalMemories: memories.length,
      totalUsers: userIds.size,
      totalGroups: groupIds.size,
      oldestMemory: memories.length > 0
        ? new Date(Math.min(...memories.map((memory) => memory.createdAt.getTime())))
        : undefined,
      newestMemory: memories.length > 0
        ? new Date(Math.max(...memories.map((memory) => memory.createdAt.getTime())))
        : undefined,
      averageMemoriesPerUser: userIds.size > 0 ? memories.length / userIds.size : 0,
    };
  }

  /**
   * 清理过期记忆
   */
  async cleanup(expiredBefore: Date): Promise<number> {
    const toDelete: string[] = [];
    for (const [id, memory] of this.memories.entries()) {
      if (
        memory.expiresAt &&
        memory.expiresAt < expiredBefore
      ) {
        toDelete.push(id);
      }
    }
    toDelete.forEach((id) => this.memories.delete(id));
    return toDelete.length;
  }

  /**
   * 清除所有记忆（测试用）
   */
  async clear(): Promise<void> {
    this.memories.clear();
  }

  /**
   * 获取所有记忆（测试用）
   */
  async getAll(): Promise<Memory[]> {
    return Array.from(this.memories.values());
  }
}
