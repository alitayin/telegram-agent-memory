/**
 * File System Store Implementation
 * 基于文件系统的存储实现，使用 JSON 文件存储记忆数据
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { Memory, SearchOptions } from '../core/types';
import { MemoryStore, QueryOptions, StoreStats } from './MemoryStore';

/**
 * 文件系统存储配置
 */
export interface FileSystemStoreConfig {
  baseDir: string; // 基础存储目录
  prettyPrint?: boolean; // 是否格式化 JSON
  autoBackup?: boolean; // 是否自动备份
  backupInterval?: number; // 备份间隔（毫秒）
}

/**
 * 文件锁管理器（简单的队列实现）
 */
class FileLock {
  private locks: Map<string, Promise<void>> = new Map();

  async acquire(key: string): Promise<() => void> {
    while (this.locks.has(key)) {
      await this.locks.get(key);
    }

    let release: () => void;
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });

    this.locks.set(key, promise);

    return () => {
      this.locks.delete(key);
      release!();
    };
  }
}

/**
 * 文件系统存储实现
 * 目录结构: baseDir/{userId}/{groupId}/memories.json
 */
export class FileSystemStore implements MemoryStore {
  private config: Required<FileSystemStoreConfig>;
  private fileLock: FileLock;

  constructor(config: FileSystemStoreConfig) {
    this.config = {
      baseDir: config.baseDir,
      prettyPrint: config.prettyPrint ?? true,
      autoBackup: config.autoBackup ?? false,
      backupInterval: config.backupInterval ?? 3600000, // 1 hour
    };
    this.fileLock = new FileLock();
  }

  /**
   * 初始化存储目录
   */
  async initialize(): Promise<void> {
    await fs.mkdir(this.config.baseDir, { recursive: true });
  }

  /**
   * 获取存储文件路径
   */
  private getFilePath(userId: string, groupId: string): string {
    return path.join(this.config.baseDir, userId, groupId, 'memories.json');
  }

  /**
   * 获取用户目录路径
   */
  private getUserDir(userId: string): string {
    return path.join(this.config.baseDir, userId);
  }

  /**
   * 读取记忆文件（无锁版本，内部使用）
   */
  private async readMemoriesUnlocked(userId: string, groupId: string): Promise<Memory[]> {
    const filePath = this.getFilePath(userId, groupId);

    try {
      const data = await fs.readFile(filePath, 'utf-8');
      const memories = JSON.parse(data, this.dateReviver) as Memory[];
      return memories;
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  /**
   * 读取记忆文件
   */
  private async readMemories(userId: string, groupId: string): Promise<Memory[]> {
    const filePath = this.getFilePath(userId, groupId);
    const release = await this.fileLock.acquire(filePath);

    try {
      return await this.readMemoriesUnlocked(userId, groupId);
    } finally {
      release();
    }
  }

  /**
   * 写入记忆文件（无锁版本，内部使用）
   */
  private async writeMemoriesUnlocked(userId: string, groupId: string, memories: Memory[]): Promise<void> {
    const filePath = this.getFilePath(userId, groupId);
    await fs.mkdir(path.dirname(filePath), { recursive: true });

    const data = this.config.prettyPrint
      ? JSON.stringify(memories, null, 2)
      : JSON.stringify(memories);

    await fs.writeFile(filePath, data, 'utf-8');
  }

  /**
   * 写入记忆文件
   */
  private async writeMemories(userId: string, groupId: string, memories: Memory[]): Promise<void> {
    const filePath = this.getFilePath(userId, groupId);
    const release = await this.fileLock.acquire(filePath);

    try {
      await this.writeMemoriesUnlocked(userId, groupId, memories);
    } finally {
      release();
    }
  }

  /**
   * JSON 日期反序列化
   */
  private dateReviver(key: string, value: any): any {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
      return new Date(value);
    }
    return value;
  }

  /**
   * 保存记忆
   */
  async save(memory: Memory): Promise<Memory> {
    if (!memory.id) {
      memory.id = uuidv4();
    }

    const now = new Date();
    memory.createdAt = memory.createdAt || now;
    memory.updatedAt = now;

    const userId = memory.metadata.userId;
    const groupId = memory.metadata.chatId;

    const filePath = this.getFilePath(userId, groupId);
    const release = await this.fileLock.acquire(filePath);

    try {
      const memories = await this.readMemoriesUnlocked(userId, groupId);
      memories.push(memory);
      await this.writeMemoriesUnlocked(userId, groupId, memories);
    } finally {
      release();
    }

    return memory;
  }

  /**
   * 根据 ID 查找记忆
   */
  async findById(id: string): Promise<Memory | null> {
    // 需要遍历所有文件查找
    const users = await this.getAllUsers();

    for (const userId of users) {
      const groups = await this.getUserGroups(userId);

      for (const groupId of groups) {
        const memories = await this.readMemories(userId, groupId);
        const memory = memories.find(m => m.id === id);

        if (memory) {
          return memory;
        }
      }
    }

    return null;
  }

  /**
   * 查找用户的所有记忆
   */
  async findByUser(userId: string, options?: QueryOptions): Promise<Memory[]> {
    const groups = await this.getUserGroups(userId);
    let allMemories: Memory[] = [];

    for (const groupId of groups) {
      const memories = await this.readMemories(userId, groupId);
      allMemories = allMemories.concat(memories);
    }

    return this.applyQueryOptions(allMemories, options);
  }

  /**
   * 查找用户在特定群组的记忆
   */
  async findByUserAndGroup(userId: string, groupId: string, options?: QueryOptions): Promise<Memory[]> {
    const memories = await this.readMemories(userId, groupId);
    return this.applyQueryOptions(memories, options);
  }

  /**
   * 删除记忆
   */
  async delete(id: string): Promise<boolean> {
    const users = await this.getAllUsers();

    for (const userId of users) {
      const groups = await this.getUserGroups(userId);

      for (const groupId of groups) {
        const memories = await this.readMemories(userId, groupId);
        const index = memories.findIndex(m => m.id === id);

        if (index !== -1) {
          memories.splice(index, 1);
          await this.writeMemories(userId, groupId, memories);
          return true;
        }
      }
    }

    return false;
  }

  /**
   * 更新记忆
   */
  async update(id: string, updates: Partial<Memory>): Promise<Memory> {
    const users = await this.getAllUsers();

    for (const userId of users) {
      const groups = await this.getUserGroups(userId);

      for (const groupId of groups) {
        const memories = await this.readMemories(userId, groupId);
        const index = memories.findIndex(m => m.id === id);

        if (index !== -1) {
          const memory = memories[index];
          Object.assign(memory, updates);
          memory.updatedAt = new Date();

          await this.writeMemories(userId, groupId, memories);
          return memory;
        }
      }
    }

    throw new Error(`Memory with id ${id} not found`);
  }

  /**
   * 搜索记忆
   */
  async search(options: SearchOptions): Promise<Memory[]> {
    let allMemories: Memory[] = [];

    if (options.userId) {
      if (options.chatId) {
        allMemories = await this.readMemories(options.userId, options.chatId);
      } else {
        allMemories = await this.findByUser(options.userId);
      }
    } else {
      // 搜索所有用户
      const users = await this.getAllUsers();
      for (const userId of users) {
        const userMemories = await this.findByUser(userId);
        allMemories = allMemories.concat(userMemories);
      }
    }

    // 应用过滤条件
    let filtered = allMemories;

    if (options.tags && options.tags.length > 0) {
      filtered = filtered.filter(m =>
        m.metadata.tags && m.metadata.tags.some(tag => options.tags!.includes(tag))
      );
    }

    if (options.category) {
      filtered = filtered.filter(m => m.metadata.category === options.category);
    }

    if (options.startDate) {
      filtered = filtered.filter(m => m.createdAt >= options.startDate!);
    }

    if (options.endDate) {
      filtered = filtered.filter(m => m.createdAt <= options.endDate!);
    }

    if (options.minImportance !== undefined) {
      filtered = filtered.filter(m =>
        m.metadata.importance !== undefined && m.metadata.importance >= options.minImportance!
      );
    }

    // 排序
    if (options.sortBy) {
      filtered.sort((a, b) => {
        let aVal: any, bVal: any;

        switch (options.sortBy) {
          case 'timestamp':
            aVal = a.createdAt.getTime();
            bVal = b.createdAt.getTime();
            break;
          case 'importance':
            aVal = a.metadata.importance || 0;
            bVal = b.metadata.importance || 0;
            break;
          case 'accessCount':
            aVal = a.accessCount || 0;
            bVal = b.accessCount || 0;
            break;
          default:
            return 0;
        }

        return options.sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
      });
    }

    // 分页
    const offset = options.offset || 0;
    const limit = options.limit || filtered.length;

    return filtered.slice(offset, offset + limit);
  }

  /**
   * 清空记忆
   */
  async clear(userId?: string): Promise<void> {
    if (userId) {
      const userDir = this.getUserDir(userId);
      await fs.rm(userDir, { recursive: true, force: true });
    } else {
      await fs.rm(this.config.baseDir, { recursive: true, force: true });
      await fs.mkdir(this.config.baseDir, { recursive: true });
    }
  }

  /**
   * 获取统计信息
   */
  async getStats(userId?: string): Promise<StoreStats> {
    let allMemories: Memory[] = [];
    const users = userId ? [userId] : await this.getAllUsers();
    const groupsSet = new Set<string>();

    for (const uid of users) {
      const groups = await this.getUserGroups(uid);

      for (const groupId of groups) {
        groupsSet.add(groupId);
        const memories = await this.readMemories(uid, groupId);
        allMemories = allMemories.concat(memories);
      }
    }

    const dates = allMemories.map(m => m.createdAt).sort((a, b) => a.getTime() - b.getTime());

    return {
      totalMemories: allMemories.length,
      totalUsers: users.length,
      totalGroups: groupsSet.size,
      oldestMemory: dates[0],
      newestMemory: dates[dates.length - 1],
      averageMemoriesPerUser: users.length > 0 ? allMemories.length / users.length : 0,
    };
  }

  /**
   * 获取所有用户 ID
   */
  private async getAllUsers(): Promise<string[]> {
    try {
      const entries = await fs.readdir(this.config.baseDir, { withFileTypes: true });
      return entries.filter(e => e.isDirectory()).map(e => e.name);
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  /**
   * 获取用户的所有群组 ID
   */
  private async getUserGroups(userId: string): Promise<string[]> {
    try {
      const userDir = this.getUserDir(userId);
      const entries = await fs.readdir(userDir, { withFileTypes: true });
      return entries.filter(e => e.isDirectory()).map(e => e.name);
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  /**
   * 应用查询选项
   */
  private applyQueryOptions(memories: Memory[], options?: QueryOptions): Memory[] {
    if (!options) {
      return memories;
    }

    let filtered = [...memories];

    // 过滤
    if (options.minImportance !== undefined) {
      filtered = filtered.filter(m =>
        m.importance !== undefined && m.importance >= options.minImportance!
      );
    }

    if (options.tags && options.tags.length > 0) {
      filtered = filtered.filter(m =>
        m.metadata.tags && m.metadata.tags.some(tag => options.tags!.includes(tag))
      );
    }

    if (options.category) {
      filtered = filtered.filter(m => m.metadata.category === options.category);
    }

    if (options.startDate) {
      filtered = filtered.filter(m => m.createdAt >= options.startDate!);
    }

    if (options.endDate) {
      filtered = filtered.filter(m => m.createdAt <= options.endDate!);
    }

    // 排序
    if (options.sortBy) {
      filtered.sort((a, b) => {
        let aVal: any, bVal: any;

        switch (options.sortBy) {
          case 'createdAt':
            aVal = a.createdAt.getTime();
            bVal = b.createdAt.getTime();
            break;
          case 'updatedAt':
            aVal = a.updatedAt.getTime();
            bVal = b.updatedAt.getTime();
            break;
          case 'importance':
            aVal = a.importance || 0;
            bVal = b.importance || 0;
            break;
          case 'accessCount':
            aVal = a.accessCount || 0;
            bVal = b.accessCount || 0;
            break;
          default:
            return 0;
        }

        return options.sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
      });
    }

    // 分页
    const offset = options.offset || 0;
    const limit = options.limit || filtered.length;

    return filtered.slice(offset, offset + limit);
  }

  /**
   * 根据重要性查找记忆
   */
  async findByImportance(minImportance: number, options?: QueryOptions): Promise<Memory[]> {
    const users = await this.getAllUsers();
    let allMemories: Memory[] = [];

    for (const userId of users) {
      const groups = await this.getUserGroups(userId);
      for (const groupId of groups) {
        const memories = await this.readMemories(userId, groupId);
        allMemories = allMemories.concat(memories);
      }
    }

    const filtered = allMemories.filter(m =>
      m.importance !== undefined && m.importance >= minImportance
    );

    return this.applyQueryOptions(filtered, options);
  }

  /**
   * 查找已过期的记忆
   */
  async findExpired(options?: QueryOptions): Promise<Memory[]> {
    const now = new Date();
    const users = await this.getAllUsers();
    let allMemories: Memory[] = [];

    for (const userId of users) {
      const groups = await this.getUserGroups(userId);
      for (const groupId of groups) {
        const memories = await this.readMemories(userId, groupId);
        allMemories = allMemories.concat(memories);
      }
    }

    const filtered = allMemories.filter(m =>
      m.expiresAt !== undefined && m.expiresAt <= now
    );

    return this.applyQueryOptions(filtered, options);
  }

  /**
   * 根据层级查找记忆
   */
  async findByLevel(level: string, options?: QueryOptions): Promise<Memory[]> {
    const users = await this.getAllUsers();
    let allMemories: Memory[] = [];

    for (const userId of users) {
      const groups = await this.getUserGroups(userId);
      for (const groupId of groups) {
        const memories = await this.readMemories(userId, groupId);
        allMemories = allMemories.concat(memories);
      }
    }

    const filtered = allMemories.filter(m => m.level === level);

    return this.applyQueryOptions(filtered, options);
  }

  /**
   * 根据分类查找记忆
   */
  async findByCategory(category: string, options?: QueryOptions): Promise<Memory[]> {
    const users = await this.getAllUsers();
    let allMemories: Memory[] = [];

    for (const userId of users) {
      const groups = await this.getUserGroups(userId);
      for (const groupId of groups) {
        const memories = await this.readMemories(userId, groupId);
        allMemories = allMemories.concat(memories);
      }
    }

    const filtered = allMemories.filter(m => m.metadata.category === category);

    return this.applyQueryOptions(filtered, options);
  }

  /**
   * 批量更新记忆
   */
  async bulkUpdate(updates: Array<{ id: string; updates: Partial<Memory> }>): Promise<number> {
    let count = 0;
    const users = await this.getAllUsers();

    for (const item of updates) {
      let found = false;

      for (const userId of users) {
        if (found) break;
        const groups = await this.getUserGroups(userId);

        for (const groupId of groups) {
          const filePath = this.getFilePath(userId, groupId);
          const release = await this.fileLock.acquire(filePath);

          try {
            const memories = await this.readMemoriesUnlocked(userId, groupId);
            const index = memories.findIndex(m => m.id === item.id);

            if (index !== -1) {
              Object.assign(memories[index], item.updates);
              memories[index].updatedAt = new Date();
              await this.writeMemoriesUnlocked(userId, groupId, memories);
              count++;
              found = true;
              break;
            }
          } finally {
            release();
          }
        }
      }
    }

    return count;
  }

  /**
   * 批量删除记忆
   */
  async bulkDelete(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;

    let count = 0;
    const users = await this.getAllUsers();
    const idsSet = new Set(ids);

    for (const userId of users) {
      const groups = await this.getUserGroups(userId);

      for (const groupId of groups) {
        const filePath = this.getFilePath(userId, groupId);
        const release = await this.fileLock.acquire(filePath);

        try {
          const memories = await this.readMemoriesUnlocked(userId, groupId);
          const filtered = memories.filter(m => {
            if (idsSet.has(m.id)) {
              count++;
              return false;
            }
            return true;
          });

          if (filtered.length !== memories.length) {
            await this.writeMemoriesUnlocked(userId, groupId, filtered);
          }
        } finally {
          release();
        }
      }
    }

    return count;
  }

  /**
   * 开始事务（文件系统存储不支持真正的事务，此方法为空实现）
   */
  async beginTransaction(): Promise<void> {
    // File system store doesn't support transactions
    // This is a no-op for compatibility
  }

  /**
   * 提交事务（文件系统存储不支持真正的事务，此方法为空实现）
   */
  async commit(): Promise<void> {
    // File system store doesn't support transactions
    // This is a no-op for compatibility
  }

  /**
   * 回滚事务（文件系统存储不支持真正的事务，此方法为空实现）
   */
  async rollback(): Promise<void> {
    // File system store doesn't support transactions
    // This is a no-op for compatibility
  }
}
