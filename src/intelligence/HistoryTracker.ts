/**
 * History Tracker - 记录和管理记忆的变更历史
 */

import { Memory } from '../core/types';
import { ResolutionAction } from './types';
import { HistoryStore } from '../storage/HistoryStore';

/**
 * 变更操作类型
 */
export type ChangeAction =
  | 'CREATE'    // 创建新记忆
  | 'UPDATE'    // 更新记忆
  | 'DELETE'    // 删除记忆
  | 'MERGE'     // 合并记忆
  | 'CONFLICT_RESOLVED'  // 冲突解决
  | 'DEDUP_MERGED';      // 去重合并

/**
 * 变更记录
 */
export interface ChangeRecord {
  id: string;
  memoryId: string;
  action: ChangeAction;
  before?: Partial<Memory>;  // 变更前的状态
  after?: Partial<Memory>;   // 变更后的状态
  reason: string;
  metadata?: {
    userId?: string;
    sessionId?: string;
    agentId?: string;
    conflictType?: string;
    mergedMemoryIds?: string[];  // 合并的记忆ID列表
    [key: string]: any;
  };
  timestamp: Date;
}

/**
 * 记录变更选项
 */
export interface RecordChangeOptions {
  memoryId: string;
  action: ChangeAction;
  before?: Partial<Memory>;
  after?: Partial<Memory>;
  reason: string;
  metadata?: Record<string, any>;
}

/**
 * 查询历史选项
 */
export interface QueryHistoryOptions {
  memoryId?: string;
  action?: ChangeAction;
  userId?: string;
  sessionId?: string;
  startDate?: Date;
  endDate?: Date;
  limit?: number;
  offset?: number;
}

/**
 * 历史统计
 */
export interface HistoryStats {
  totalChanges: number;
  changesByAction: Record<ChangeAction, number>;
  mostActiveMemories: Array<{ memoryId: string; changeCount: number }>;
  recentChanges: ChangeRecord[];
}

/**
 * 回滚选项
 */
export interface RollbackOptions {
  memoryId: string;
  toVersion?: number;      // 回滚到指定版本
  toTimestamp?: Date;      // 回滚到指定时间点
  dryRun?: boolean;        // 仅预览，不实际执行
}

/**
 * 回滚结果
 */
export interface RollbackResult {
  success: boolean;
  memoryId: string;
  fromVersion: number;
  toVersion: number;
  restoredMemory?: Memory;
  changes: ChangeRecord[];
  error?: string;
}

/**
 * History Tracker - 历史追踪器
 */
export class HistoryTracker {
  private store: HistoryStore;
  private lastTimestamp: number = 0;

  constructor(store: HistoryStore) {
    this.store = store;
  }

  /**
   * 记录变更
   */
  async recordChange(options: RecordChangeOptions): Promise<ChangeRecord> {
    // 确保时间戳是递增的，避免排序问题
    let timestamp = Date.now();
    if (timestamp <= this.lastTimestamp) {
      timestamp = this.lastTimestamp + 1;
    }
    this.lastTimestamp = timestamp;

    const record: ChangeRecord = {
      id: this.generateId(),
      memoryId: options.memoryId,
      action: options.action,
      before: options.before,
      after: options.after,
      reason: options.reason,
      metadata: options.metadata,
      timestamp: new Date(timestamp)
    };

    await this.store.addRecord(record);
    return record;
  }

  /**
   * 记录创建操作
   */
  async recordCreate(memory: Memory, reason: string = 'New memory created'): Promise<ChangeRecord> {
    return this.recordChange({
      memoryId: memory.id,
      action: 'CREATE',
      after: this.extractRelevantFields(memory),
      reason,
      metadata: {
        userId: memory.metadata.userId,
        chatId: memory.metadata.chatId
      }
    });
  }

  /**
   * 记录更新操作
   */
  async recordUpdate(
    memoryId: string,
    before: Memory,
    after: Memory,
    reason: string
  ): Promise<ChangeRecord> {
    return this.recordChange({
      memoryId,
      action: 'UPDATE',
      before: this.extractRelevantFields(before),
      after: this.extractRelevantFields(after),
      reason,
      metadata: {
        userId: after.metadata.userId,
        chatId: after.metadata.chatId
      }
    });
  }

  /**
   * 记录删除操作
   */
  async recordDelete(memory: Memory, reason: string = 'Memory deleted'): Promise<ChangeRecord> {
    return this.recordChange({
      memoryId: memory.id,
      action: 'DELETE',
      before: this.extractRelevantFields(memory),
      reason,
      metadata: {
        userId: memory.metadata.userId,
        chatId: memory.metadata.chatId
      }
    });
  }

  /**
   * 记录合并操作
   */
  async recordMerge(
    targetMemoryId: string,
    sourceMemoryIds: string[],
    before: Memory,
    after: Memory,
    reason: string = 'Memories merged'
  ): Promise<ChangeRecord> {
    return this.recordChange({
      memoryId: targetMemoryId,
      action: 'MERGE',
      before: this.extractRelevantFields(before),
      after: this.extractRelevantFields(after),
      reason,
      metadata: {
        mergedMemoryIds: sourceMemoryIds,
        userId: after.metadata.userId,
        chatId: after.metadata.chatId
      }
    });
  }

  /**
   * 记录冲突解决
   */
  async recordConflictResolution(
    memoryId: string,
    before: Memory,
    after: Memory,
    conflictType: string,
    reason: string
  ): Promise<ChangeRecord> {
    return this.recordChange({
      memoryId,
      action: 'CONFLICT_RESOLVED',
      before: this.extractRelevantFields(before),
      after: this.extractRelevantFields(after),
      reason,
      metadata: {
        conflictType,
        userId: after.metadata.userId,
        chatId: after.metadata.chatId
      }
    });
  }

  /**
   * 记录去重合并
   */
  async recordDedupMerge(
    targetMemoryId: string,
    duplicateIds: string[],
    before: Memory,
    after: Memory,
    reason: string = 'Duplicate memories merged'
  ): Promise<ChangeRecord> {
    return this.recordChange({
      memoryId: targetMemoryId,
      action: 'DEDUP_MERGED',
      before: this.extractRelevantFields(before),
      after: this.extractRelevantFields(after),
      reason,
      metadata: {
        mergedMemoryIds: duplicateIds,
        userId: after.metadata.userId,
        chatId: after.metadata.chatId
      }
    });
  }

  /**
   * 获取记忆的完整历史
   */
  async getHistory(memoryId: string, limit?: number): Promise<ChangeRecord[]> {
    return this.store.getHistory(memoryId, limit);
  }

  /**
   * 查询历史记录
   */
  async query(options: QueryHistoryOptions): Promise<ChangeRecord[]> {
    return this.store.query(options);
  }

  /**
   * 获取时间范围内的变更
   */
  async getChangesByDateRange(startDate: Date, endDate: Date, limit?: number): Promise<ChangeRecord[]> {
    return this.query({
      startDate,
      endDate,
      limit
    });
  }

  /**
   * 获取用户的所有变更
   */
  async getUserChanges(userId: string, limit?: number): Promise<ChangeRecord[]> {
    return this.query({
      userId,
      limit
    });
  }

  /**
   * 获取特定操作类型的变更
   */
  async getChangesByAction(action: ChangeAction, limit?: number): Promise<ChangeRecord[]> {
    return this.query({
      action,
      limit
    });
  }

  /**
   * 获取历史统计
   */
  async getStats(options?: { userId?: string; startDate?: Date; endDate?: Date }): Promise<HistoryStats> {
    const records = await this.query({
      userId: options?.userId,
      startDate: options?.startDate,
      endDate: options?.endDate
    });

    // 统计各类操作数量
    const changesByAction: Record<ChangeAction, number> = {
      CREATE: 0,
      UPDATE: 0,
      DELETE: 0,
      MERGE: 0,
      CONFLICT_RESOLVED: 0,
      DEDUP_MERGED: 0
    };

    const memoryChangeCounts = new Map<string, number>();

    for (const record of records) {
      changesByAction[record.action]++;
      memoryChangeCounts.set(
        record.memoryId,
        (memoryChangeCounts.get(record.memoryId) || 0) + 1
      );
    }

    // 找出最活跃的记忆
    const mostActiveMemories = Array.from(memoryChangeCounts.entries())
      .map(([memoryId, changeCount]) => ({ memoryId, changeCount }))
      .sort((a, b) => b.changeCount - a.changeCount)
      .slice(0, 10);

    // 最近的变更
    const recentChanges = records
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, 20);

    return {
      totalChanges: records.length,
      changesByAction,
      mostActiveMemories,
      recentChanges
    };
  }

  /**
   * 回滚到历史版本
   */
  async rollback(options: RollbackOptions): Promise<RollbackResult> {
    const history = await this.getHistory(options.memoryId);

    if (history.length === 0) {
      return {
        success: false,
        memoryId: options.memoryId,
        fromVersion: 0,
        toVersion: 0,
        changes: [],
        error: 'No history found for this memory'
      };
    }

    // history 数组是按时间倒序排列的（最新的在前）
    // history[0] 是最新的记录，history[history.length - 1] 是最早的记录

    // 找到目标版本
    let targetRecord: ChangeRecord | undefined;
    let targetVersion: number;

    if (options.toVersion !== undefined) {
      // 按版本号查找（版本号是从历史数组的末尾开始计数）
      // toVersion=0 表示最早的版本，在数组末尾
      // toVersion=1 表示第二个版本，在数组倒数第二个位置
      const indexFromEnd = history.length - 1 - options.toVersion;
      if (indexFromEnd >= 0 && indexFromEnd < history.length) {
        targetRecord = history[indexFromEnd];
        targetVersion = options.toVersion;
      }
    } else if (options.toTimestamp) {
      // 按时间戳查找最接近的版本
      targetRecord = history
        .filter(r => r.timestamp <= options.toTimestamp!)
        .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())[0];

      if (targetRecord) {
        const indexInHistory = history.indexOf(targetRecord);
        targetVersion = history.length - 1 - indexInHistory;
      }
    }

    if (!targetRecord) {
      return {
        success: false,
        memoryId: options.memoryId,
        fromVersion: history.length - 1,
        toVersion: 0,
        changes: [],
        error: 'Target version not found'
      };
    }

    // 对于 CREATE 操作，使用 after 作为恢复状态
    // 对于其他操作，使用 before 作为恢复状态
    const restoreState = targetRecord.action === 'CREATE'
      ? targetRecord.after
      : targetRecord.before;

    if (!restoreState) {
      return {
        success: false,
        memoryId: options.memoryId,
        fromVersion: history.length - 1,
        toVersion: 0,
        changes: [],
        error: 'Target version has no state to restore'
      };
    }

    const currentVersion = history.length - 1;
    const targetIndexInHistory = history.indexOf(targetRecord);

    // 如果是 dry run，只返回预览
    if (options.dryRun) {
      return {
        success: true,
        memoryId: options.memoryId,
        fromVersion: currentVersion,
        toVersion: targetVersion!,
        restoredMemory: restoreState as Memory,
        changes: history.slice(0, targetIndexInHistory + 1).reverse()
      };
    }

    // 实际执行回滚（需要外部存储支持）
    // 这里只记录回滚操作
    await this.recordChange({
      memoryId: options.memoryId,
      action: 'UPDATE',
      before: history[0].after,
      after: restoreState,
      reason: `Rolled back from version ${currentVersion} to version ${targetVersion!}`,
      metadata: {
        rollback: true,
        fromVersion: currentVersion,
        toVersion: targetVersion!
      }
    });

    return {
      success: true,
      memoryId: options.memoryId,
      fromVersion: currentVersion,
      toVersion: targetVersion!,
      restoredMemory: restoreState as Memory,
      changes: history.slice(0, targetIndexInHistory + 1).reverse()
    };
  }

  /**
   * 清理旧历史记录
   */
  async cleanup(options?: { olderThan?: Date; keepRecent?: number }): Promise<number> {
    return this.store.cleanup(options);
  }

  /**
   * 提取记忆的相关字段（用于历史记录）
   */
  private extractRelevantFields(memory: Memory): Partial<Memory> {
    return {
      id: memory.id,
      content: memory.content,
      metadata: memory.metadata,
      importance: memory.importance,
      accessCount: memory.accessCount,
      version: memory.version,
      updatedAt: memory.updatedAt
    };
  }

  /**
   * 生成唯一ID
   */
  private generateId(): string {
    return `hist_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
