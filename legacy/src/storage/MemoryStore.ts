/**
 * Memory Store Interface
 * 存储抽象接口，定义记忆数据的持久化操作
 */

import { Memory, SearchOptions } from '../core/types';

/**
 * Query options for memory retrieval
 */
export interface QueryOptions {
  limit?: number;
  offset?: number;
  sortBy?: 'createdAt' | 'updatedAt' | 'importance' | 'accessCount';
  sortOrder?: 'asc' | 'desc';
  minImportance?: number;
  tags?: string[];
  category?: string;
  startDate?: Date;
  endDate?: Date;
}

/**
 * Memory Store abstract interface
 * 所有存储实现必须实现此接口
 */
export interface MemoryStore {
  /**
   * 保存一条记忆
   * @param memory 记忆对象
   * @returns 保存后的记忆（包含生成的 ID）
   */
  save(memory: Memory): Promise<Memory>;

  /**
   * 根据 ID 查找记忆
   * @param id 记忆 ID
   * @returns 记忆对象，如果不存在则返回 null
   */
  findById(id: string): Promise<Memory | null>;

  /**
   * 查找用户的所有记忆
   * @param userId 用户 ID
   * @param options 查询选项
   * @returns 记忆数组
   */
  findByUser(userId: string, options?: QueryOptions): Promise<Memory[]>;

  /**
   * 查找用户在特定群组的记忆
   * @param userId 用户 ID
   * @param groupId 群组 ID
   * @param options 查询选项
   * @returns 记忆数组
   */
  findByUserAndGroup(userId: string, groupId: string, options?: QueryOptions): Promise<Memory[]>;

  /**
   * 删除一条记忆
   * @param id 记忆 ID
   * @returns 是否删除成功
   */
  delete(id: string): Promise<boolean>;

  /**
   * 更新记忆
   * @param id 记忆 ID
   * @param updates 要更新的字段
   * @returns 更新后的记忆
   */
  update(id: string, updates: Partial<Memory>): Promise<Memory>;

  /**
   * 搜索记忆（支持复杂查询）
   * @param options 搜索选项
   * @returns 记忆数组
   */
  search(options: SearchOptions): Promise<Memory[]>;

  /**
   * 清空所有记忆或特定用户的记忆
   * @param userId 可选的用户 ID，如果提供则只清空该用户的记忆
   */
  clear(userId?: string): Promise<void>;

  /**
   * 获取存储统计信息
   * @param userId 可选的用户 ID
   * @returns 统计信息
   */
  getStats(userId?: string): Promise<StoreStats>;

  /**
   * 根据重要性查找记忆
   * @param minImportance 最小重要性评分
   * @param options 查询选项
   * @returns 记忆数组
   */
  findByImportance(minImportance: number, options?: QueryOptions): Promise<Memory[]>;

  /**
   * 查找已过期的记忆
   * @param options 查询选项
   * @returns 记忆数组
   */
  findExpired(options?: QueryOptions): Promise<Memory[]>;

  /**
   * 根据层级查找记忆
   * @param level 记忆层级
   * @param options 查询选项
   * @returns 记忆数组
   */
  findByLevel(level: string, options?: QueryOptions): Promise<Memory[]>;

  /**
   * 根据分类查找记忆
   * @param category 分类
   * @param options 查询选项
   * @returns 记忆数组
   */
  findByCategory(category: string, options?: QueryOptions): Promise<Memory[]>;

  /**
   * 批量更新记忆
   * @param updates 更新数组，每项包含 id 和要更新的字段
   * @returns 更新的记忆数量
   */
  bulkUpdate(updates: Array<{ id: string; updates: Partial<Memory> }>): Promise<number>;

  /**
   * 批量删除记忆
   * @param ids 要删除的记忆 ID 数组
   * @returns 删除的记忆数量
   */
  bulkDelete(ids: string[]): Promise<number>;

  /**
   * 开始事务
   */
  beginTransaction(): Promise<void>;

  /**
   * 提交事务
   */
  commit(): Promise<void>;

  /**
   * 回滚事务
   */
  rollback(): Promise<void>;
}

/**
 * 存储统计信息
 */
export interface StoreStats {
  totalMemories: number;
  totalUsers: number;
  totalGroups: number;
  oldestMemory?: Date;
  newestMemory?: Date;
  averageMemoriesPerUser: number;
}
