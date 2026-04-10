/**
 * Lifecycle Manager - 生命周期管理器
 *
 * 核心功能：
 * 1. 重要性评分：多因素计算（内容重要性、访问频率、时间衰减、用户标记）
 * 2. 自动过期：低重要性记忆自动过期
 * 3. 访问追踪：记录每次访问并更新统计
 * 4. 清理机制：定期清理过期记忆
 */

import { Memory } from '../core/types';
import { FactType } from './types';

/**
 * 过期选项
 */
export interface ExpirationOptions {
  maxAge?: number;           // 最大年龄（天）
  minImportance?: number;    // 最小重要性阈值
  minAccessCount?: number;   // 最小访问次数
}

/**
 * 清理结果
 */
export interface CleanupResult {
  processed: number;         // 处理的记忆数量
  archived: number;          // 归档的记忆数量
  deleted: number;           // 删除的记忆数量
  freedSpace: number;        // 释放的空间（字节）
}

/**
 * 重要性因素权重
 */
export interface ImportanceWeights {
  accessScore: number;       // 访问频率权重 (默认 0.3)
  recencyScore: number;      // 时间新鲜度权重 (默认 0.3)
  typeScore: number;         // 内容类型权重 (默认 0.2)
  explicitScore: number;     // 用户显式标记权重 (默认 0.2)
}

/**
 * 生命周期管理器配置
 */
export interface LifecycleConfig {
  weights?: Partial<ImportanceWeights>;
  decayHalfLife?: number;    // 时间衰减半衰期（天），默认 30
  maxAccessCount?: number;   // 访问计数上限，默认 10
  defaultExpiration?: ExpirationOptions;
}

/**
 * 生命周期管理器
 */
export class LifecycleManager {
  private weights: ImportanceWeights;
  private decayHalfLife: number;
  private maxAccessCount: number;
  private defaultExpiration: ExpirationOptions;
  private accessTracker: Map<string, { count: number; lastAccess: Date }>;

  constructor(config: LifecycleConfig = {}) {
    // 初始化权重
    this.weights = {
      accessScore: config.weights?.accessScore ?? 0.3,
      recencyScore: config.weights?.recencyScore ?? 0.3,
      typeScore: config.weights?.typeScore ?? 0.2,
      explicitScore: config.weights?.explicitScore ?? 0.2,
    };

    this.decayHalfLife = config.decayHalfLife ?? 30;
    this.maxAccessCount = config.maxAccessCount ?? 10;
    this.defaultExpiration = config.defaultExpiration ?? {
      maxAge: 90,
      minImportance: 0.2,
      minAccessCount: 1,
    };

    this.accessTracker = new Map();
  }

  /**
   * 计算记忆的重要性评分
   *
   * @param memory - 记忆对象
   * @returns 重要性评分 (0-1)
   */
  calculateImportance(memory: Memory): number {
    // 1. 访问频率评分 (0-0.3)
    const accessCount = memory.accessCount ?? 0;
    const normalizedAccess = Math.min(accessCount, this.maxAccessCount) / this.maxAccessCount;
    const accessScore = normalizedAccess * this.weights.accessScore;

    // 2. 时间新鲜度评分 (0-0.3)
    const recency = this.calculateRecency(memory.updatedAt);
    const recencyScore = recency * this.weights.recencyScore;

    // 3. 内容类型评分 (0-0.2)
    const factType = memory.metadata.factType as FactType | undefined;
    const typeWeight = this.getTypeWeight(factType);
    const typeScore = typeWeight * this.weights.typeScore;

    // 4. 用户显式标记评分 (0-0.2)
    const explicitImportance = memory.metadata.importance ?? 0;
    const explicitScore = explicitImportance * this.weights.explicitScore;

    // 总分
    const totalScore = accessScore + recencyScore + typeScore + explicitScore;

    return Math.min(Math.max(totalScore, 0), 1);
  }

  /**
   * 计算时间新鲜度
   * 使用指数衰减：score = exp(-days / halfLife)
   *
   * @param date - 更新时间
   * @returns 新鲜度评分 (0-1)
   */
  private calculateRecency(date: Date): number {
    const now = Date.now();
    const timestamp = date instanceof Date ? date.getTime() : new Date(date).getTime();
    const daysSince = (now - timestamp) / (1000 * 60 * 60 * 24);

    // 指数衰减：halfLife 天后降到 0.5
    return Math.exp(-daysSince / this.decayHalfLife);
  }

  /**
   * 获取事实类型的权重
   *
   * @param type - 事实类型
   * @returns 类型权重 (0-1)
   */
  private getTypeWeight(type?: FactType): number {
    if (!type) return 0.5;

    const weights: Partial<Record<FactType, number>> = {
      preference: 1.0,      // 偏好最重要
      entity: 0.9,          // 实体信息
      relationship: 0.8,    // 关系
      procedural: 0.7,      // 程序性知识
      event: 0.6,           // 事件会过时
      fact: 0.8,            // 一般事实
    };

    return weights[type] ?? 0.5;
  }

  /**
   * 追踪记忆访问
   *
   * @param memoryId - 记忆 ID
   */
  async trackAccess(memoryId: string): Promise<void> {
    const tracker = this.accessTracker.get(memoryId) ?? {
      count: 0,
      lastAccess: new Date(),
    };

    tracker.count += 1;
    tracker.lastAccess = new Date();

    this.accessTracker.set(memoryId, tracker);
  }

  /**
   * 获取访问统计
   *
   * @param memoryId - 记忆 ID
   * @returns 访问统计
   */
  getAccessStats(memoryId: string): { count: number; lastAccess: Date } | null {
    return this.accessTracker.get(memoryId) ?? null;
  }

  /**
   * 判断记忆是否应该过期
   *
   * @param memory - 记忆对象
   * @param options - 过期选项
   * @returns 是否应该过期
   */
  shouldExpire(memory: Memory, options?: ExpirationOptions): boolean {
    const opts = { ...this.defaultExpiration, ...options };

    // 检查年龄
    if (opts.maxAge !== undefined) {
      const age = this.getMemoryAge(memory);
      if (age > opts.maxAge) {
        return true;
      }
    }

    // 检查重要性
    if (opts.minImportance !== undefined) {
      const importance = this.calculateImportance(memory);
      if (importance < opts.minImportance) {
        return true;
      }
    }

    // 检查访问次数
    if (opts.minAccessCount !== undefined) {
      const accessCount = memory.accessCount ?? 0;
      if (accessCount < opts.minAccessCount) {
        return true;
      }
    }

    return false;
  }

  /**
   * 获取记忆年龄（天）
   *
   * @param memory - 记忆对象
   * @returns 年龄（天）
   */
  private getMemoryAge(memory: Memory): number {
    const now = Date.now();
    const created = memory.createdAt instanceof Date
      ? memory.createdAt.getTime()
      : new Date(memory.createdAt).getTime();
    return (now - created) / (1000 * 60 * 60 * 24);
  }

  /**
   * 获取应该过期的记忆列表
   *
   * @param memories - 记忆列表
   * @param options - 过期选项
   * @returns 应该过期的记忆列表
   */
  getExpiredMemories(memories: Memory[], options?: ExpirationOptions): Memory[] {
    return memories.filter(memory => this.shouldExpire(memory, options));
  }

  /**
   * 执行清理操作
   *
   * @param memories - 所有记忆
   * @param options - 过期选项
   * @param archiveCallback - 归档回调函数
   * @param deleteCallback - 删除回调函数
   * @returns 清理结果
   */
  async cleanup(
    memories: Memory[],
    options?: ExpirationOptions,
    archiveCallback?: (memory: Memory) => Promise<void>,
    deleteCallback?: (memory: Memory) => Promise<void>
  ): Promise<CleanupResult> {
    const expiredMemories = this.getExpiredMemories(memories, options);

    let archived = 0;
    let deleted = 0;
    let freedSpace = 0;

    for (const memory of expiredMemories) {
      const importance = this.calculateImportance(memory);
      const memorySize = this.calculateMemorySize(memory);

      // 重要性 > 0.1 的记忆归档，否则删除
      if (importance > 0.1 && archiveCallback) {
        await archiveCallback(memory);
        archived++;
      } else if (deleteCallback) {
        await deleteCallback(memory);
        deleted++;
      }

      freedSpace += memorySize;
    }

    return {
      processed: expiredMemories.length,
      archived,
      deleted,
      freedSpace,
    };
  }

  /**
   * 计算记忆占用的空间（字节）
   *
   * @param memory - 记忆对象
   * @returns 空间大小（字节）
   */
  private calculateMemorySize(memory: Memory): number {
    const jsonString = JSON.stringify(memory);
    return new Blob([jsonString]).size;
  }

  /**
   * 批量更新访问统计
   *
   * @param memories - 记忆列表
   * @returns 更新后的记忆列表
   */
  applyAccessStats(memories: Memory[]): Memory[] {
    return memories.map(memory => {
      const stats = this.accessTracker.get(memory.id);
      if (stats) {
        return {
          ...memory,
          accessCount: (memory.accessCount ?? 0) + stats.count,
          lastAccessedAt: stats.lastAccess,
        };
      }
      return memory;
    });
  }

  /**
   * 清空访问追踪器
   */
  clearAccessTracker(): void {
    this.accessTracker.clear();
  }

  /**
   * 获取重要性分布统计
   *
   * @param memories - 记忆列表
   * @returns 重要性分布
   */
  getImportanceDistribution(memories: Memory[]): {
    high: number;      // >= 0.7
    medium: number;    // 0.4 - 0.7
    low: number;       // < 0.4
    average: number;
  } {
    let high = 0;
    let medium = 0;
    let low = 0;
    let total = 0;

    for (const memory of memories) {
      const importance = this.calculateImportance(memory);
      total += importance;

      if (importance >= 0.7) {
        high++;
      } else if (importance >= 0.4) {
        medium++;
      } else {
        low++;
      }
    }

    return {
      high,
      medium,
      low,
      average: memories.length > 0 ? total / memories.length : 0,
    };
  }
}
