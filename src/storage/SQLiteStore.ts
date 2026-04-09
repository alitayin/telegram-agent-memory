/**
 * SQLite Store Implementation
 * 基于 SQLite 的存储实现，提供高性能的关系型数据库存储
 */

import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { Memory, SearchOptions } from '../core/types';
import { MemoryStore, QueryOptions, StoreStats } from './MemoryStore';

/**
 * SQLite 存储配置
 */
export interface SQLiteStoreConfig {
  dbPath: string; // 数据库文件路径
  verbose?: boolean; // 是否启用详细日志
  readonly?: boolean; // 是否只读模式
  fileMustExist?: boolean; // 数据库文件必须存在
  timeout?: number; // 超时时间（毫秒）
}

/**
 * SQLite 存储实现
 * 使用 better-sqlite3 提供同步 API 和高性能
 */
export class SQLiteStore implements MemoryStore {
  private db: Database.Database;
  private config: SQLiteStoreConfig;

  constructor(config: SQLiteStoreConfig) {
    this.config = config;

    const options: any = {
      timeout: config.timeout || 5000,
    };

    if (config.verbose !== undefined) {
      options.verbose = config.verbose ? console.log : undefined;
    }

    if (config.readonly !== undefined) {
      options.readonly = config.readonly;
    }

    if (config.fileMustExist !== undefined) {
      options.fileMustExist = config.fileMustExist;
    }

    this.db = new Database(config.dbPath, options);

    this.initialize();
  }

  /**
   * 初始化数据库表和索引
   */
  private initialize(): void {
    // 创建 memories 表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        content TEXT NOT NULL,
        embedding BLOB,
        metadata TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        access_count INTEGER DEFAULT 0,
        last_accessed_at INTEGER,
        extracted_facts TEXT,
        importance REAL,
        expires_at INTEGER,
        level TEXT,
        version INTEGER DEFAULT 1
      )
    `);

    // 创建索引以优化查询性能
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_user_id ON memories(user_id);
      CREATE INDEX IF NOT EXISTS idx_chat_id ON memories(chat_id);
      CREATE INDEX IF NOT EXISTS idx_user_chat ON memories(user_id, chat_id);
      CREATE INDEX IF NOT EXISTS idx_created_at ON memories(created_at);
      CREATE INDEX IF NOT EXISTS idx_updated_at ON memories(updated_at);
      CREATE INDEX IF NOT EXISTS idx_importance ON memories(importance);
      CREATE INDEX IF NOT EXISTS idx_expires_at ON memories(expires_at);
      CREATE INDEX IF NOT EXISTS idx_level ON memories(level);
    `);

    // 启用 WAL 模式以提高并发性能
    this.db.pragma('journal_mode = WAL');
  }

  /**
   * 将 Memory 对象转换为数据库行
   */
  private memoryToRow(memory: Memory): any {
    return {
      id: memory.id,
      user_id: memory.metadata.userId,
      chat_id: memory.metadata.chatId,
      content: memory.content,
      embedding: memory.embedding ? Buffer.from(new Float64Array(memory.embedding).buffer) : null,
      metadata: JSON.stringify(memory.metadata),
      created_at: memory.createdAt.getTime(),
      updated_at: memory.updatedAt.getTime(),
      access_count: memory.accessCount || 0,
      last_accessed_at: memory.lastAccessedAt ? memory.lastAccessedAt.getTime() : null,
      extracted_facts: memory.extractedFacts ? JSON.stringify(memory.extractedFacts) : null,
      importance: memory.importance ?? null,
      expires_at: memory.expiresAt ? memory.expiresAt.getTime() : null,
      level: memory.level ?? null,
      version: memory.version ?? 1,
    };
  }

  /**
   * 将数据库行转换为 Memory 对象
   */
  private rowToMemory(row: any): Memory {
    let embedding: number[] | undefined;

    if (row.embedding) {
      const buffer = Buffer.from(row.embedding);
      const float64Array = new Float64Array(buffer.buffer, buffer.byteOffset, buffer.length / 8);
      embedding = Array.from(float64Array);
    }

    return {
      id: row.id,
      content: row.content,
      embedding,
      metadata: JSON.parse(row.metadata),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      accessCount: row.access_count,
      lastAccessedAt: row.last_accessed_at ? new Date(row.last_accessed_at) : undefined,
      extractedFacts: row.extracted_facts ? JSON.parse(row.extracted_facts) : undefined,
      importance: row.importance ?? undefined,
      expiresAt: row.expires_at ? new Date(row.expires_at) : undefined,
      level: row.level ?? undefined,
      version: row.version ?? undefined,
    };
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

    const row = this.memoryToRow(memory);

    const stmt = this.db.prepare(`
      INSERT INTO memories (
        id, user_id, chat_id, content, embedding, metadata,
        created_at, updated_at, access_count, last_accessed_at,
        extracted_facts, importance, expires_at, level, version
      ) VALUES (
        @id, @user_id, @chat_id, @content, @embedding, @metadata,
        @created_at, @updated_at, @access_count, @last_accessed_at,
        @extracted_facts, @importance, @expires_at, @level, @version
      )
    `);

    stmt.run(row);

    return memory;
  }

  /**
   * 根据 ID 查找记忆
   */
  async findById(id: string): Promise<Memory | null> {
    const stmt = this.db.prepare('SELECT * FROM memories WHERE id = ?');
    const row = stmt.get(id);

    return row ? this.rowToMemory(row) : null;
  }

  /**
   * 查找用户的所有记忆
   */
  async findByUser(userId: string, options?: QueryOptions): Promise<Memory[]> {
    let query = 'SELECT * FROM memories WHERE user_id = ?';
    const params: any[] = [userId];

    query = this.applyQueryOptions(query, params, options);

    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params);

    return rows.map(row => this.rowToMemory(row));
  }

  /**
   * 查找用户在特定群组的记忆
   */
  async findByUserAndGroup(userId: string, groupId: string, options?: QueryOptions): Promise<Memory[]> {
    let query = 'SELECT * FROM memories WHERE user_id = ? AND chat_id = ?';
    const params: any[] = [userId, groupId];

    query = this.applyQueryOptions(query, params, options);

    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params);

    return rows.map(row => this.rowToMemory(row));
  }

  /**
   * 删除记忆
   */
  async delete(id: string): Promise<boolean> {
    const stmt = this.db.prepare('DELETE FROM memories WHERE id = ?');
    const result = stmt.run(id);

    return result.changes > 0;
  }

  /**
   * 更新记忆
   */
  async update(id: string, updates: Partial<Memory>): Promise<Memory> {
    const existing = await this.findById(id);

    if (!existing) {
      throw new Error(`Memory with id ${id} not found`);
    }

    const updated = { ...existing, ...updates };
    updated.updatedAt = new Date();

    const row = this.memoryToRow(updated);

    const stmt = this.db.prepare(`
      UPDATE memories SET
        content = @content,
        embedding = @embedding,
        metadata = @metadata,
        updated_at = @updated_at,
        access_count = @access_count,
        last_accessed_at = @last_accessed_at,
        extracted_facts = @extracted_facts,
        importance = @importance,
        expires_at = @expires_at,
        level = @level,
        version = @version
      WHERE id = @id
    `);

    stmt.run(row);

    return updated;
  }

  /**
   * 搜索记忆
   */
  async search(options: SearchOptions): Promise<Memory[]> {
    let query = 'SELECT * FROM memories WHERE 1=1';
    const params: any[] = [];

    if (options.userId) {
      query += ' AND user_id = ?';
      params.push(options.userId);
    }

    if (options.chatId) {
      query += ' AND chat_id = ?';
      params.push(options.chatId);
    }

    if (options.startDate) {
      query += ' AND created_at >= ?';
      params.push(options.startDate.getTime());
    }

    if (options.endDate) {
      query += ' AND created_at <= ?';
      params.push(options.endDate.getTime());
    }

    if (options.minImportance !== undefined) {
      query += ' AND importance >= ?';
      params.push(options.minImportance);
    }

    if (options.category) {
      query += ' AND json_extract(metadata, \'$.category\') = ?';
      params.push(options.category);
    }

    if (options.tags && options.tags.length > 0) {
      // SQLite JSON 数组查询
      const tagConditions = options.tags.map(() =>
        'EXISTS (SELECT 1 FROM json_each(json_extract(metadata, \'$.tags\')) WHERE value = ?)'
      ).join(' OR ');
      query += ` AND (${tagConditions})`;
      params.push(...options.tags);
    }

    // 排序
    if (options.sortBy) {
      const sortColumn = this.getSortColumn(options.sortBy);
      const sortOrder = options.sortOrder === 'asc' ? 'ASC' : 'DESC';
      query += ` ORDER BY ${sortColumn} ${sortOrder}`;
    } else {
      query += ' ORDER BY created_at DESC';
    }

    // 分页
    if (options.limit) {
      query += ' LIMIT ?';
      params.push(options.limit);
    }

    if (options.offset) {
      query += ' OFFSET ?';
      params.push(options.offset);
    }

    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params);

    return rows.map(row => this.rowToMemory(row));
  }

  /**
   * 清空记忆
   */
  async clear(userId?: string): Promise<void> {
    if (userId) {
      const stmt = this.db.prepare('DELETE FROM memories WHERE user_id = ?');
      stmt.run(userId);
    } else {
      this.db.exec('DELETE FROM memories');
    }
  }

  /**
   * 获取统计信息
   */
  async getStats(userId?: string): Promise<StoreStats> {
    let query = `
      SELECT
        COUNT(*) as total_memories,
        COUNT(DISTINCT user_id) as total_users,
        COUNT(DISTINCT chat_id) as total_groups,
        MIN(created_at) as oldest_memory,
        MAX(created_at) as newest_memory
      FROM memories
    `;

    if (userId) {
      query += ' WHERE user_id = ?';
    }

    const stmt = this.db.prepare(query);
    const row = userId ? stmt.get(userId) : stmt.get();

    if (!row) {
      return {
        totalMemories: 0,
        totalUsers: 0,
        totalGroups: 0,
        oldestMemory: undefined,
        newestMemory: undefined,
        averageMemoriesPerUser: 0,
      };
    }

    const result = row as any;
    const totalMemories = result.total_memories || 0;
    const totalUsers = result.total_users || 0;

    return {
      totalMemories,
      totalUsers,
      totalGroups: result.total_groups || 0,
      oldestMemory: result.oldest_memory ? new Date(result.oldest_memory) : undefined,
      newestMemory: result.newest_memory ? new Date(result.newest_memory) : undefined,
      averageMemoriesPerUser: totalUsers > 0 ? totalMemories / totalUsers : 0,
    };
  }

  /**
   * 应用查询选项到 SQL 查询
   */
  private applyQueryOptions(query: string, params: any[], options?: QueryOptions): string {
    if (!options) {
      return query;
    }

    if (options.minImportance !== undefined) {
      query += ' AND importance >= ?';
      params.push(options.minImportance);
    }

    if (options.category) {
      query += ' AND json_extract(metadata, \'$.category\') = ?';
      params.push(options.category);
    }

    if (options.tags && options.tags.length > 0) {
      const tagConditions = options.tags.map(() =>
        'EXISTS (SELECT 1 FROM json_each(json_extract(metadata, \'$.tags\')) WHERE value = ?)'
      ).join(' OR ');
      query += ` AND (${tagConditions})`;
      params.push(...options.tags);
    }

    if (options.startDate) {
      query += ' AND created_at >= ?';
      params.push(options.startDate.getTime());
    }

    if (options.endDate) {
      query += ' AND created_at <= ?';
      params.push(options.endDate.getTime());
    }

    // 排序
    if (options.sortBy) {
      const sortColumn = this.getSortColumn(options.sortBy);
      const sortOrder = options.sortOrder === 'asc' ? 'ASC' : 'DESC';
      query += ` ORDER BY ${sortColumn} ${sortOrder}`;
    } else {
      query += ' ORDER BY created_at DESC';
    }

    // 分页
    if (options.limit) {
      query += ' LIMIT ?';
      params.push(options.limit);
    }

    if (options.offset) {
      query += ' OFFSET ?';
      params.push(options.offset);
    }

    return query;
  }

  /**
   * 获取排序列名
   */
  private getSortColumn(sortBy: string): string {
    switch (sortBy) {
      case 'createdAt':
        return 'created_at';
      case 'updatedAt':
        return 'updated_at';
      case 'importance':
        return 'json_extract(metadata, \'$.importance\')';
      case 'accessCount':
        return 'access_count';
      default:
        return 'created_at';
    }
  }

  /**
   * 关闭数据库连接
   */
  close(): void {
    this.db.close();
  }

  /**
   * 执行数据库备份
   */
  async backup(backupPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.backup(backupPath)
        .then(() => resolve())
        .catch(reject);
    });
  }

  /**
   * 优化数据库（VACUUM）
   */
  optimize(): void {
    this.db.exec('VACUUM');
  }

  /**
   * 获取数据库信息
   */
  getInfo(): any {
    const info = {
      inTransaction: this.db.inTransaction,
      open: this.db.open,
      readonly: this.db.readonly,
      memory: this.db.memory,
    };

    return info;
  }

  /**
   * 根据重要性查找记忆
   */
  async findByImportance(minImportance: number, options?: QueryOptions): Promise<Memory[]> {
    let query = 'SELECT * FROM memories WHERE importance >= ?';
    const params: any[] = [minImportance];

    query = this.applyQueryOptions(query, params, options);

    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params);

    return rows.map(row => this.rowToMemory(row));
  }

  /**
   * 查找已过期的记忆
   */
  async findExpired(options?: QueryOptions): Promise<Memory[]> {
    const now = Date.now();
    let query = 'SELECT * FROM memories WHERE expires_at IS NOT NULL AND expires_at <= ?';
    const params: any[] = [now];

    query = this.applyQueryOptions(query, params, options);

    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params);

    return rows.map(row => this.rowToMemory(row));
  }

  /**
   * 根据层级查找记忆
   */
  async findByLevel(level: string, options?: QueryOptions): Promise<Memory[]> {
    let query = 'SELECT * FROM memories WHERE level = ?';
    const params: any[] = [level];

    query = this.applyQueryOptions(query, params, options);

    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params);

    return rows.map(row => this.rowToMemory(row));
  }

  /**
   * 根据分类查找记忆
   */
  async findByCategory(category: string, options?: QueryOptions): Promise<Memory[]> {
    let query = 'SELECT * FROM memories WHERE json_extract(metadata, \'$.category\') = ?';
    const params: any[] = [category];

    query = this.applyQueryOptions(query, params, options);

    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params);

    return rows.map(row => this.rowToMemory(row));
  }

  /**
   * 批量更新记忆
   */
  async bulkUpdate(updates: Array<{ id: string; updates: Partial<Memory> }>): Promise<number> {
    const transaction = this.db.transaction((items: Array<{ id: string; updates: Partial<Memory> }>) => {
      let count = 0;
      for (const item of items) {
        const existing = this.db.prepare('SELECT * FROM memories WHERE id = ?').get(item.id);
        if (existing) {
          const memory = this.rowToMemory(existing);
          const updated = { ...memory, ...item.updates };
          updated.updatedAt = new Date();

          const row = this.memoryToRow(updated);
          const stmt = this.db.prepare(`
            UPDATE memories SET
              content = @content,
              embedding = @embedding,
              metadata = @metadata,
              updated_at = @updated_at,
              access_count = @access_count,
              last_accessed_at = @last_accessed_at,
              extracted_facts = @extracted_facts,
              importance = @importance,
              expires_at = @expires_at,
              level = @level,
              version = @version
            WHERE id = @id
          `);
          stmt.run(row);
          count++;
        }
      }
      return count;
    });

    return transaction(updates);
  }

  /**
   * 批量删除记忆
   */
  async bulkDelete(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;

    const placeholders = ids.map(() => '?').join(',');
    const stmt = this.db.prepare(`DELETE FROM memories WHERE id IN (${placeholders})`);
    const result = stmt.run(...ids);

    return result.changes;
  }

  /**
   * 开始事务
   */
  async beginTransaction(): Promise<void> {
    this.db.exec('BEGIN TRANSACTION');
  }

  /**
   * 提交事务
   */
  async commit(): Promise<void> {
    this.db.exec('COMMIT');
  }

  /**
   * 回滚事务
   */
  async rollback(): Promise<void> {
    this.db.exec('ROLLBACK');
  }
}
