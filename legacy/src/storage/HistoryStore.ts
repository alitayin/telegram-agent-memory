/**
 * History Store - 历史记录的持久化存储
 */

import { ChangeRecord, ChangeAction, QueryHistoryOptions } from '../intelligence/HistoryTracker';

/**
 * History Store 接口
 */
export interface HistoryStore {
  /**
   * 添加历史记录
   */
  addRecord(record: ChangeRecord): Promise<void>;

  /**
   * 获取记忆的历史记录
   */
  getHistory(memoryId: string, limit?: number): Promise<ChangeRecord[]>;

  /**
   * 查询历史记录
   */
  query(options: QueryHistoryOptions): Promise<ChangeRecord[]>;

  /**
   * 清理旧记录
   */
  cleanup(options?: { olderThan?: Date; keepRecent?: number }): Promise<number>;

  /**
   * 删除记忆的所有历史
   */
  deleteHistory(memoryId: string): Promise<void>;

  /**
   * 清空所有历史
   */
  clear(): Promise<void>;
}

/**
 * 内存实现的 History Store
 */
export class InMemoryHistoryStore implements HistoryStore {
  private records: Map<string, ChangeRecord[]> = new Map();
  private allRecords: ChangeRecord[] = [];

  async addRecord(record: ChangeRecord): Promise<void> {
    // 添加到全局列表
    this.allRecords.push(record);

    // 添加到按 memoryId 索引的列表
    const memoryRecords = this.records.get(record.memoryId) || [];
    memoryRecords.push(record);
    this.records.set(record.memoryId, memoryRecords);
  }

  async getHistory(memoryId: string, limit?: number): Promise<ChangeRecord[]> {
    const records = this.records.get(memoryId) || [];

    // 按时间倒序排列
    const sorted = [...records].sort((a, b) =>
      b.timestamp.getTime() - a.timestamp.getTime()
    );

    return limit ? sorted.slice(0, limit) : sorted;
  }

  async query(options: QueryHistoryOptions): Promise<ChangeRecord[]> {
    let results = [...this.allRecords];

    // 按 memoryId 过滤
    if (options.memoryId) {
      results = results.filter(r => r.memoryId === options.memoryId);
    }

    // 按 action 过滤
    if (options.action) {
      results = results.filter(r => r.action === options.action);
    }

    // 按 userId 过滤
    if (options.userId) {
      results = results.filter(r => r.metadata?.userId === options.userId);
    }

    // 按 sessionId 过滤
    if (options.sessionId) {
      results = results.filter(r => r.metadata?.sessionId === options.sessionId);
    }

    // 按日期范围过滤
    if (options.startDate) {
      results = results.filter(r => r.timestamp >= options.startDate!);
    }
    if (options.endDate) {
      results = results.filter(r => r.timestamp <= options.endDate!);
    }

    // 排序（按时间倒序）
    results.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    // 分页
    const offset = options.offset || 0;
    const limit = options.limit || results.length;

    return results.slice(offset, offset + limit);
  }

  async cleanup(options?: { olderThan?: Date; keepRecent?: number }): Promise<number> {
    let deletedCount = 0;

    if (options?.olderThan) {
      // 删除指定日期之前的记录
      const before = this.allRecords.length;
      this.allRecords = this.allRecords.filter(r => r.timestamp >= options.olderThan!);
      deletedCount = before - this.allRecords.length;

      // 重建索引
      this.rebuildIndex();
    }

    if (options?.keepRecent) {
      // 只保留最近的 N 条记录
      const sorted = [...this.allRecords].sort((a, b) =>
        b.timestamp.getTime() - a.timestamp.getTime()
      );

      const before = this.allRecords.length;
      this.allRecords = sorted.slice(0, options.keepRecent);
      deletedCount = before - this.allRecords.length;

      // 重建索引
      this.rebuildIndex();
    }

    return deletedCount;
  }

  async deleteHistory(memoryId: string): Promise<void> {
    // 从索引中删除
    this.records.delete(memoryId);

    // 从全局列表中删除
    this.allRecords = this.allRecords.filter(r => r.memoryId !== memoryId);
  }

  async clear(): Promise<void> {
    this.records.clear();
    this.allRecords = [];
  }

  /**
   * 重建索引
   */
  private rebuildIndex(): void {
    this.records.clear();
    for (const record of this.allRecords) {
      const memoryRecords = this.records.get(record.memoryId) || [];
      memoryRecords.push(record);
      this.records.set(record.memoryId, memoryRecords);
    }
  }

  /**
   * 获取统计信息（用于调试）
   */
  getStats(): { totalRecords: number; uniqueMemories: number } {
    return {
      totalRecords: this.allRecords.length,
      uniqueMemories: this.records.size
    };
  }
}

/**
 * SQLite 实现的 History Store
 */
export class SQLiteHistoryStore implements HistoryStore {
  private db: any;
  private tableName: string;

  constructor(db: any, tableName: string = 'history') {
    this.db = db;
    this.tableName = tableName;
    this.initialize();
  }

  /**
   * 初始化数据库表
   */
  private initialize(): void {
    const createTableSQL = `
      CREATE TABLE IF NOT EXISTS ${this.tableName} (
        id TEXT PRIMARY KEY,
        memory_id TEXT NOT NULL,
        action TEXT NOT NULL,
        before_state TEXT,
        after_state TEXT,
        reason TEXT NOT NULL,
        metadata TEXT,
        timestamp INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )
    `;

    this.db.exec(createTableSQL);

    // 创建索引
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_memory_id ON ${this.tableName}(memory_id)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_timestamp ON ${this.tableName}(timestamp)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_action ON ${this.tableName}(action)`);
  }

  async addRecord(record: ChangeRecord): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT INTO ${this.tableName}
      (id, memory_id, action, before_state, after_state, reason, metadata, timestamp, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      record.id,
      record.memoryId,
      record.action,
      record.before ? JSON.stringify(record.before) : null,
      record.after ? JSON.stringify(record.after) : null,
      record.reason,
      record.metadata ? JSON.stringify(record.metadata) : null,
      record.timestamp.getTime(),
      Date.now()
    );
  }

  async getHistory(memoryId: string, limit?: number): Promise<ChangeRecord[]> {
    const sql = `
      SELECT * FROM ${this.tableName}
      WHERE memory_id = ?
      ORDER BY timestamp DESC
      ${limit ? `LIMIT ${limit}` : ''}
    `;

    const stmt = this.db.prepare(sql);
    const rows = stmt.all(memoryId);

    return rows.map((row: any) => this.rowToRecord(row));
  }

  async query(options: QueryHistoryOptions): Promise<ChangeRecord[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (options.memoryId) {
      conditions.push('memory_id = ?');
      params.push(options.memoryId);
    }

    if (options.action) {
      conditions.push('action = ?');
      params.push(options.action);
    }

    if (options.userId) {
      conditions.push("json_extract(metadata, '$.userId') = ?");
      params.push(options.userId);
    }

    if (options.sessionId) {
      conditions.push("json_extract(metadata, '$.sessionId') = ?");
      params.push(options.sessionId);
    }

    if (options.startDate) {
      conditions.push('timestamp >= ?');
      params.push(options.startDate.getTime());
    }

    if (options.endDate) {
      conditions.push('timestamp <= ?');
      params.push(options.endDate.getTime());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = options.offset || 0;
    const limit = options.limit || 100;

    const sql = `
      SELECT * FROM ${this.tableName}
      ${whereClause}
      ORDER BY timestamp DESC
      LIMIT ${limit} OFFSET ${offset}
    `;

    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params);

    return rows.map((row: any) => this.rowToRecord(row));
  }

  async cleanup(options?: { olderThan?: Date; keepRecent?: number }): Promise<number> {
    let deletedCount = 0;

    if (options?.olderThan) {
      const stmt = this.db.prepare(`
        DELETE FROM ${this.tableName}
        WHERE timestamp < ?
      `);

      const result = stmt.run(options.olderThan.getTime());
      deletedCount = result.changes;
    }

    if (options?.keepRecent) {
      // 获取要保留的最小时间戳
      const stmt = this.db.prepare(`
        SELECT timestamp FROM ${this.tableName}
        ORDER BY timestamp DESC
        LIMIT 1 OFFSET ?
      `);

      const row = stmt.get(options.keepRecent);

      if (row) {
        const deleteStmt = this.db.prepare(`
          DELETE FROM ${this.tableName}
          WHERE timestamp < ?
        `);

        const result = deleteStmt.run(row.timestamp);
        deletedCount = result.changes;
      }
    }

    return deletedCount;
  }

  async deleteHistory(memoryId: string): Promise<void> {
    const stmt = this.db.prepare(`
      DELETE FROM ${this.tableName}
      WHERE memory_id = ?
    `);

    stmt.run(memoryId);
  }

  async clear(): Promise<void> {
    this.db.exec(`DELETE FROM ${this.tableName}`);
  }

  /**
   * 将数据库行转换为 ChangeRecord
   */
  private rowToRecord(row: any): ChangeRecord {
    return {
      id: row.id,
      memoryId: row.memory_id,
      action: row.action as ChangeAction,
      before: row.before_state ? JSON.parse(row.before_state) : undefined,
      after: row.after_state ? JSON.parse(row.after_state) : undefined,
      reason: row.reason,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
      timestamp: new Date(row.timestamp)
    };
  }

  /**
   * 获取统计信息
   */
  async getStats(): Promise<{ totalRecords: number; uniqueMemories: number }> {
    const totalStmt = this.db.prepare(`SELECT COUNT(*) as count FROM ${this.tableName}`);
    const uniqueStmt = this.db.prepare(`SELECT COUNT(DISTINCT memory_id) as count FROM ${this.tableName}`);

    const totalRow = totalStmt.get();
    const uniqueRow = uniqueStmt.get();

    return {
      totalRecords: totalRow.count,
      uniqueMemories: uniqueRow.count
    };
  }
}
