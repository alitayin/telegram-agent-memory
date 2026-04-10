/**
 * History Tracker 单元测试
 */

import { HistoryTracker, ChangeAction, ChangeRecord } from '../../src/intelligence/HistoryTracker';
import { InMemoryHistoryStore } from '../../src/storage/HistoryStore';
import { Memory } from '../../src/core/types';

describe('HistoryTracker', () => {
  let tracker: HistoryTracker;
  let store: InMemoryHistoryStore;

  beforeEach(() => {
    store = new InMemoryHistoryStore();
    tracker = new HistoryTracker(store);
  });

  // 辅助函数：创建测试记忆
  const createTestMemory = (id: string, content: string, userId: string = 'user_123'): Memory => ({
    id,
    content,
    embedding: [0.1, 0.2, 0.3],
    metadata: {
      userId,
      chatId: 'chat_123',
      timestamp: new Date(),
      importance: 0.5
    },
    createdAt: new Date(),
    updatedAt: new Date(),
    version: 1,
    accessCount: 0
  });

  describe('recordCreate', () => {
    it('应该记录创建操作', async () => {
      const memory = createTestMemory('mem_1', '用户喜欢披萨');

      const record = await tracker.recordCreate(memory);

      expect(record.action).toBe('CREATE');
      expect(record.memoryId).toBe('mem_1');
      expect(record.after?.content).toBe('用户喜欢披萨');
      expect(record.before).toBeUndefined();
      expect(record.metadata?.userId).toBe('user_123');
    });

    it('应该使用自定义原因', async () => {
      const memory = createTestMemory('mem_1', '用户在北京');
      const customReason = '从对话中提取的新事实';

      const record = await tracker.recordCreate(memory, customReason);

      expect(record.reason).toBe(customReason);
    });
  });

  describe('recordUpdate', () => {
    it('应该记录更新操作', async () => {
      const before = createTestMemory('mem_1', '用户在北京');
      const after = { ...before, content: '用户在上海', updatedAt: new Date() };

      const record = await tracker.recordUpdate('mem_1', before, after, '位置变更');

      expect(record.action).toBe('UPDATE');
      expect(record.before?.content).toBe('用户在北京');
      expect(record.after?.content).toBe('用户在上海');
      expect(record.reason).toBe('位置变更');
    });

    it('应该记录重要性变化', async () => {
      const before = createTestMemory('mem_1', '用户喜欢咖啡');
      before.importance = 0.5;
      const after = { ...before, importance: 0.8, updatedAt: new Date() };

      const record = await tracker.recordUpdate('mem_1', before, after, '重要性提升');

      expect(record.before?.importance).toBe(0.5);
      expect(record.after?.importance).toBe(0.8);
    });
  });

  describe('recordDelete', () => {
    it('应该记录删除操作', async () => {
      const memory = createTestMemory('mem_1', '临时信息');

      const record = await tracker.recordDelete(memory);

      expect(record.action).toBe('DELETE');
      expect(record.before?.content).toBe('临时信息');
      expect(record.after).toBeUndefined();
    });
  });

  describe('recordMerge', () => {
    it('应该记录合并操作', async () => {
      const before = createTestMemory('mem_1', '用户喜欢披萨');
      const after = { ...before, content: '用户喜欢披萨，尤其是意大利香肠口味', updatedAt: new Date() };

      const record = await tracker.recordMerge(
        'mem_1',
        ['mem_2', 'mem_3'],
        before,
        after,
        '合并相似记忆'
      );

      expect(record.action).toBe('MERGE');
      expect(record.metadata?.mergedMemoryIds).toEqual(['mem_2', 'mem_3']);
      expect(record.after?.content).toContain('意大利香肠');
    });
  });

  describe('recordConflictResolution', () => {
    it('应该记录冲突解决', async () => {
      const before = createTestMemory('mem_1', '用户在北京工作');
      const after = { ...before, content: '用户在上海工作', updatedAt: new Date() };

      const record = await tracker.recordConflictResolution(
        'mem_1',
        before,
        after,
        'direct',
        '检测到位置冲突，使用最新信息'
      );

      expect(record.action).toBe('CONFLICT_RESOLVED');
      expect(record.metadata?.conflictType).toBe('direct');
      expect(record.reason).toContain('冲突');
    });
  });

  describe('recordDedupMerge', () => {
    it('应该记录去重合并', async () => {
      const before = createTestMemory('mem_1', '用户喜欢披萨');
      const after = { ...before, accessCount: 3, updatedAt: new Date() };

      const record = await tracker.recordDedupMerge(
        'mem_1',
        ['mem_2'],
        before,
        after
      );

      expect(record.action).toBe('DEDUP_MERGED');
      expect(record.metadata?.mergedMemoryIds).toEqual(['mem_2']);
    });
  });

  describe('getHistory', () => {
    it('应该返回记忆的完整历史', async () => {
      const memory = createTestMemory('mem_1', '初始内容');

      // 创建
      await tracker.recordCreate(memory);

      // 更新
      const updated = { ...memory, content: '更新内容', updatedAt: new Date() };
      await tracker.recordUpdate('mem_1', memory, updated, '内容更新');

      // 再次更新
      const updated2 = { ...updated, content: '最终内容', updatedAt: new Date() };
      await tracker.recordUpdate('mem_1', updated, updated2, '再次更新');

      const history = await tracker.getHistory('mem_1');

      expect(history).toHaveLength(3);
      expect(history[0].action).toBe('UPDATE'); // 最新的在前
      expect(history[0].after?.content).toBe('最终内容');
      expect(history[2].action).toBe('CREATE'); // 最早的在后
    });

    it('应该支持限制返回数量', async () => {
      const memory = createTestMemory('mem_1', '内容');

      for (let i = 0; i < 5; i++) {
        await tracker.recordUpdate(
          'mem_1',
          memory,
          { ...memory, content: `内容 ${i}`, updatedAt: new Date() },
          `更新 ${i}`
        );
      }

      const history = await tracker.getHistory('mem_1', 3);

      expect(history).toHaveLength(3);
    });

    it('应该返回空数组如果没有历史', async () => {
      const history = await tracker.getHistory('non_existent');

      expect(history).toEqual([]);
    });
  });

  describe('query', () => {
    beforeEach(async () => {
      // 准备测试数据
      const mem1 = createTestMemory('mem_1', '内容1', 'user_1');
      const mem2 = createTestMemory('mem_2', '内容2', 'user_2');

      await tracker.recordCreate(mem1);
      await tracker.recordCreate(mem2);
      await tracker.recordUpdate('mem_1', mem1, { ...mem1, content: '更新1' }, '更新');
      await tracker.recordDelete(mem2);
    });

    it('应该按操作类型查询', async () => {
      const creates = await tracker.getChangesByAction('CREATE');
      const deletes = await tracker.getChangesByAction('DELETE');

      expect(creates).toHaveLength(2);
      expect(deletes).toHaveLength(1);
    });

    it('应该按用户查询', async () => {
      const user1Changes = await tracker.getUserChanges('user_1');

      expect(user1Changes).toHaveLength(2); // CREATE + UPDATE
      expect(user1Changes.every(r => r.metadata?.userId === 'user_1')).toBe(true);
    });

    it('应该按日期范围查询', async () => {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
      const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000);

      const records = await tracker.getChangesByDateRange(oneHourAgo, oneHourLater);

      expect(records.length).toBeGreaterThan(0);
    });

    it('应该支持分页', async () => {
      const page1 = await tracker.query({ limit: 2, offset: 0 });
      const page2 = await tracker.query({ limit: 2, offset: 2 });

      expect(page1).toHaveLength(2);
      expect(page2).toHaveLength(2);
      expect(page1[0].id).not.toBe(page2[0].id);
    });
  });

  describe('getStats', () => {
    beforeEach(async () => {
      const mem1 = createTestMemory('mem_1', '内容1');
      const mem2 = createTestMemory('mem_2', '内容2');

      await tracker.recordCreate(mem1);
      await tracker.recordCreate(mem2);
      await tracker.recordUpdate('mem_1', mem1, { ...mem1, content: '更新' }, '更新');
      await tracker.recordUpdate('mem_1', mem1, { ...mem1, content: '再更新' }, '再更新');
      await tracker.recordDelete(mem2);
      await tracker.recordMerge('mem_1', ['mem_3'], mem1, mem1, '合并');
    });

    it('应该返回正确的统计信息', async () => {
      const stats = await tracker.getStats();

      expect(stats.totalChanges).toBe(6);
      expect(stats.changesByAction.CREATE).toBe(2);
      expect(stats.changesByAction.UPDATE).toBe(2);
      expect(stats.changesByAction.DELETE).toBe(1);
      expect(stats.changesByAction.MERGE).toBe(1);
    });

    it('应该返回最活跃的记忆', async () => {
      const stats = await tracker.getStats();

      expect(stats.mostActiveMemories).toHaveLength(2);
      expect(stats.mostActiveMemories[0].memoryId).toBe('mem_1');
      expect(stats.mostActiveMemories[0].changeCount).toBe(4); // CREATE + 2 UPDATE + MERGE
    });

    it('应该返回最近的变更', async () => {
      const stats = await tracker.getStats();

      expect(stats.recentChanges.length).toBeGreaterThan(0);
      expect(stats.recentChanges.length).toBeLessThanOrEqual(20);
    });

    it('应该支持按用户过滤统计', async () => {
      const mem3 = createTestMemory('mem_3', '内容3', 'user_2');
      await tracker.recordCreate(mem3);

      const stats = await tracker.getStats({ userId: 'user_123' });

      expect(stats.totalChanges).toBe(6); // 不包括 user_2 的记录
    });

    it('应该支持按日期范围过滤统计', async () => {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

      const stats = await tracker.getStats({ startDate: oneHourAgo });

      expect(stats.totalChanges).toBeGreaterThan(0);
    });
  });

  describe('rollback', () => {
    let memory: Memory;
    let updated1: Memory;
    let updated2: Memory;

    beforeEach(async () => {
      memory = createTestMemory('mem_1', '初始内容');
      updated1 = { ...memory, content: '第一次更新', updatedAt: new Date() };
      updated2 = { ...updated1, content: '第二次更新', updatedAt: new Date() };

      await tracker.recordCreate(memory);
      await tracker.recordUpdate('mem_1', memory, updated1, '第一次更新');
      await tracker.recordUpdate('mem_1', updated1, updated2, '第二次更新');
    });

    it('应该支持按版本号回滚', async () => {
      const result = await tracker.rollback({
        memoryId: 'mem_1',
        toVersion: 1, // 回滚到第一次更新
        dryRun: true
      });

      expect(result.success).toBe(true);
      expect(result.fromVersion).toBe(2);
      expect(result.toVersion).toBe(1);
      expect(result.restoredMemory?.content).toBe('初始内容');
    });

    it('应该支持 dry run 模式', async () => {
      const historyBefore = await tracker.getHistory('mem_1');

      const result = await tracker.rollback({
        memoryId: 'mem_1',
        toVersion: 0,
        dryRun: true
      });

      const historyAfter = await tracker.getHistory('mem_1');

      expect(result.success).toBe(true);
      expect(historyBefore.length).toBe(historyAfter.length); // 没有新增记录
    });

    it('应该在实际回滚时记录操作', async () => {
      const historyBefore = await tracker.getHistory('mem_1');

      await tracker.rollback({
        memoryId: 'mem_1',
        toVersion: 1,
        dryRun: false
      });

      const historyAfter = await tracker.getHistory('mem_1');

      expect(historyAfter.length).toBe(historyBefore.length + 1); // 新增了回滚记录
      expect(historyAfter[0].metadata?.rollback).toBe(true);
    });

    it('应该返回回滚的变更列表', async () => {
      const result = await tracker.rollback({
        memoryId: 'mem_1',
        toVersion: 0,
        dryRun: true
      });

      expect(result.changes).toHaveLength(3); // 从版本 0 到版本 2 的所有变更
    });

    it('应该处理不存在的记忆', async () => {
      const result = await tracker.rollback({
        memoryId: 'non_existent',
        toVersion: 0
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('No history found');
    });

    it('应该处理无效的版本号', async () => {
      const result = await tracker.rollback({
        memoryId: 'mem_1',
        toVersion: 999
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('cleanup', () => {
    beforeEach(async () => {
      // 创建一些旧记录
      const memory = createTestMemory('mem_1', '内容');

      for (let i = 0; i < 10; i++) {
        await tracker.recordUpdate(
          'mem_1',
          memory,
          { ...memory, content: `内容 ${i}` },
          `更新 ${i}`
        );
      }
    });

    it('应该清理旧记录', async () => {
      const statsBefore = await store.getStats();

      const deletedCount = await tracker.cleanup({
        keepRecent: 5
      });

      const statsAfter = await store.getStats();

      expect(deletedCount).toBe(5);
      expect(statsAfter.totalRecords).toBe(5);
      expect(statsBefore.totalRecords - statsAfter.totalRecords).toBe(deletedCount);
    });

    it('应该按日期清理', async () => {
      const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const deletedCount = await tracker.cleanup({
        olderThan: futureDate
      });

      expect(deletedCount).toBe(10); // 所有记录都比未来日期旧
    });
  });

  describe('边界情况', () => {
    it('应该处理空的历史查询', async () => {
      const history = await tracker.getHistory('non_existent');

      expect(history).toEqual([]);
    });

    it('应该处理并发记录', async () => {
      const memory = createTestMemory('mem_1', '内容');

      // 并发创建多个记录
      await Promise.all([
        tracker.recordCreate(memory),
        tracker.recordUpdate('mem_1', memory, memory, '更新1'),
        tracker.recordUpdate('mem_1', memory, memory, '更新2')
      ]);

      const history = await tracker.getHistory('mem_1');

      expect(history.length).toBeGreaterThanOrEqual(3);
    });

    it('应该处理大量历史记录', async () => {
      const memory = createTestMemory('mem_1', '内容');

      // 创建 1000 条记录
      for (let i = 0; i < 1000; i++) {
        await tracker.recordUpdate('mem_1', memory, memory, `更新 ${i}`);
      }

      const history = await tracker.getHistory('mem_1', 100);

      expect(history).toHaveLength(100);
    });

    it('应该正确处理特殊字符', async () => {
      const memory = createTestMemory('mem_1', '包含特殊字符: "引号" \'单引号\' \n换行');

      const record = await tracker.recordCreate(memory);

      expect(record.after?.content).toContain('引号');
      expect(record.after?.content).toContain('换行');
    });
  });

  describe('性能测试', () => {
    it('应该快速查询大量记录', async () => {
      const memory = createTestMemory('mem_1', '内容');

      // 创建 100 条记录
      for (let i = 0; i < 100; i++) {
        await tracker.recordUpdate('mem_1', memory, memory, `更新 ${i}`);
      }

      const startTime = Date.now();
      await tracker.getHistory('mem_1');
      const endTime = Date.now();

      expect(endTime - startTime).toBeLessThan(100); // 应该在 100ms 内完成
    });

    it('应该快速生成统计信息', async () => {
      // 创建多个记忆的记录
      for (let i = 0; i < 50; i++) {
        const memory = createTestMemory(`mem_${i}`, `内容 ${i}`);
        await tracker.recordCreate(memory);
      }

      const startTime = Date.now();
      await tracker.getStats();
      const endTime = Date.now();

      expect(endTime - startTime).toBeLessThan(100);
    });
  });
});
