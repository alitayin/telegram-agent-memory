/**
 * Lifecycle Manager 单元测试
 */

import { LifecycleManager } from '../../src/intelligence/LifecycleManager';
import { Memory } from '../../src/core/types';

describe('LifecycleManager', () => {
  let lifecycleManager: LifecycleManager;

  beforeEach(() => {
    lifecycleManager = new LifecycleManager();
  });

  describe('calculateImportance', () => {
    it('应该为新创建的记忆计算基础重要性', () => {
      const memory: Memory = {
        id: 'mem_1',
        content: '用户喜欢披萨',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          factType: 'preference',
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 0,
      };

      const importance = lifecycleManager.calculateImportance(memory);

      // 新记忆：访问0次(0) + 时间新鲜(0.3) + 偏好类型(0.2) + 无显式标记(0) = 0.5
      expect(importance).toBeGreaterThan(0.4);
      expect(importance).toBeLessThan(0.6);
    });

    it('应该为高访问频率的记忆给予更高评分', () => {
      const memory: Memory = {
        id: 'mem_2',
        content: '用户名字是 John',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          factType: 'entity',
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 10,
      };

      const importance = lifecycleManager.calculateImportance(memory);

      // 高访问：访问10次(0.3) + 时间新鲜(0.3) + 实体类型(0.18) + 无显式标记(0) = 0.78
      expect(importance).toBeGreaterThan(0.7);
    });

    it('应该为旧记忆降低重要性评分', () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 60); // 60天前

      const memory: Memory = {
        id: 'mem_3',
        content: '昨天开会',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: oldDate,
          factType: 'event',
        },
        createdAt: oldDate,
        updatedAt: oldDate,
        accessCount: 0,
      };

      const importance = lifecycleManager.calculateImportance(memory);

      // 旧记忆的时间衰减应该显著降低评分
      expect(importance).toBeLessThan(0.3);
    });

    it('应该考虑用户显式标记的重要性', () => {
      const memory: Memory = {
        id: 'mem_4',
        content: '重要的会议记录',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          importance: 1.0, // 用户标记为最重要
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 0,
      };

      const importance = lifecycleManager.calculateImportance(memory);

      // 显式标记：访问0次(0) + 时间新鲜(0.3) + 无类型(0.1) + 显式标记(0.2) = 0.6
      expect(importance).toBeGreaterThan(0.5);
    });

    it('应该根据事实类型给予不同权重', () => {
      const preferenceMemory: Memory = {
        id: 'mem_5',
        content: '喜欢咖啡',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          factType: 'preference',
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 0,
      };

      const eventMemory: Memory = {
        id: 'mem_6',
        content: '昨天开会',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          factType: 'event',
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 0,
      };

      const prefImportance = lifecycleManager.calculateImportance(preferenceMemory);
      const eventImportance = lifecycleManager.calculateImportance(eventMemory);

      // 偏好类型应该比事件类型更重要
      expect(prefImportance).toBeGreaterThan(eventImportance);
    });
  });

  describe('trackAccess', () => {
    it('应该追踪记忆访问', async () => {
      const memoryId = 'mem_1';

      await lifecycleManager.trackAccess(memoryId);
      await lifecycleManager.trackAccess(memoryId);
      await lifecycleManager.trackAccess(memoryId);

      const stats = lifecycleManager.getAccessStats(memoryId);

      expect(stats).not.toBeNull();
      expect(stats?.count).toBe(3);
      expect(stats?.lastAccess).toBeInstanceOf(Date);
    });

    it('应该为不同记忆独立追踪', async () => {
      await lifecycleManager.trackAccess('mem_1');
      await lifecycleManager.trackAccess('mem_1');
      await lifecycleManager.trackAccess('mem_2');

      const stats1 = lifecycleManager.getAccessStats('mem_1');
      const stats2 = lifecycleManager.getAccessStats('mem_2');

      expect(stats1?.count).toBe(2);
      expect(stats2?.count).toBe(1);
    });

    it('应该返回 null 对于未追踪的记忆', () => {
      const stats = lifecycleManager.getAccessStats('non_existent');
      expect(stats).toBeNull();
    });
  });

  describe('shouldExpire', () => {
    it('应该标记超过最大年龄的记忆为过期', () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100); // 100天前

      const memory: Memory = {
        id: 'mem_1',
        content: '旧记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: oldDate,
        },
        createdAt: oldDate,
        updatedAt: oldDate,
        accessCount: 0,
      };

      const shouldExpire = lifecycleManager.shouldExpire(memory, { maxAge: 90 });
      expect(shouldExpire).toBe(true);
    });

    it('应该标记低重要性记忆为过期', () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 60);

      const memory: Memory = {
        id: 'mem_2',
        content: '低重要性记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: oldDate,
          factType: 'event',
        },
        createdAt: oldDate,
        updatedAt: oldDate,
        accessCount: 0,
      };

      const shouldExpire = lifecycleManager.shouldExpire(memory, { minImportance: 0.5 });
      expect(shouldExpire).toBe(true);
    });

    it('应该保留高重要性记忆', () => {
      const memory: Memory = {
        id: 'mem_3',
        content: '重要记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          factType: 'preference',
          importance: 1.0,
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 10,
      };

      const shouldExpire = lifecycleManager.shouldExpire(memory, { minImportance: 0.5 });
      expect(shouldExpire).toBe(false);
    });

    it('应该标记低访问次数的记忆为过期', () => {
      const memory: Memory = {
        id: 'mem_4',
        content: '未访问记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 0,
      };

      const shouldExpire = lifecycleManager.shouldExpire(memory, { minAccessCount: 2 });
      expect(shouldExpire).toBe(true);
    });
  });

  describe('getExpiredMemories', () => {
    it('应该返回所有过期的记忆', () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100);

      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '旧记忆',
          metadata: { userId: 'user_1', chatId: 'chat_1', timestamp: oldDate },
          createdAt: oldDate,
          updatedAt: oldDate,
          accessCount: 0,
        },
        {
          id: 'mem_2',
          content: '新记忆',
          metadata: { userId: 'user_1', chatId: 'chat_1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 5,
        },
        {
          id: 'mem_3',
          content: '另一个旧记忆',
          metadata: { userId: 'user_1', chatId: 'chat_1', timestamp: oldDate },
          createdAt: oldDate,
          updatedAt: oldDate,
          accessCount: 0,
        },
      ];

      const expired = lifecycleManager.getExpiredMemories(memories, { maxAge: 90 });

      expect(expired).toHaveLength(2);
      expect(expired.map(m => m.id)).toContain('mem_1');
      expect(expired.map(m => m.id)).toContain('mem_3');
    });

    it('应该返回空数组如果没有过期记忆', () => {
      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '新记忆',
          metadata: { userId: 'user_1', chatId: 'chat_1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 5,
        },
      ];

      const expired = lifecycleManager.getExpiredMemories(memories, { maxAge: 90 });
      expect(expired).toHaveLength(0);
    });
  });

  describe('cleanup', () => {
    it('应该归档和删除过期记忆', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100);

      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '重要但旧的记忆',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: oldDate,
            factType: 'preference',
          },
          createdAt: oldDate,
          updatedAt: oldDate,
          accessCount: 5,
        },
        {
          id: 'mem_2',
          content: '不重要的旧记忆',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: oldDate,
            factType: 'event',
          },
          createdAt: oldDate,
          updatedAt: oldDate,
          accessCount: 0,
        },
      ];

      const archived: string[] = [];
      const deleted: string[] = [];

      const result = await lifecycleManager.cleanup(
        memories,
        { maxAge: 90 },
        async (memory) => { archived.push(memory.id); },
        async (memory) => { deleted.push(memory.id); }
      );

      expect(result.processed).toBe(2);
      expect(result.archived + result.deleted).toBe(2);
      expect(result.freedSpace).toBeGreaterThan(0);
    });

    it('应该正确计算释放的空间', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100);

      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '过期记忆',
          metadata: { userId: 'user_1', chatId: 'chat_1', timestamp: oldDate },
          createdAt: oldDate,
          updatedAt: oldDate,
          accessCount: 0,
        },
      ];

      const result = await lifecycleManager.cleanup(
        memories,
        { maxAge: 90 },
        undefined,
        async () => {}
      );

      expect(result.freedSpace).toBeGreaterThan(0);
    });
  });

  describe('applyAccessStats', () => {
    it('应该将访问统计应用到记忆', async () => {
      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '记忆1',
          metadata: { userId: 'user_1', chatId: 'chat_1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 2,
        },
        {
          id: 'mem_2',
          content: '记忆2',
          metadata: { userId: 'user_1', chatId: 'chat_1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 0,
        },
      ];

      await lifecycleManager.trackAccess('mem_1');
      await lifecycleManager.trackAccess('mem_1');
      await lifecycleManager.trackAccess('mem_2');

      const updated = lifecycleManager.applyAccessStats(memories);

      expect(updated[0].accessCount).toBe(4); // 2 + 2
      expect(updated[0].lastAccessedAt).toBeInstanceOf(Date);
      expect(updated[1].accessCount).toBe(1); // 0 + 1
      expect(updated[1].lastAccessedAt).toBeInstanceOf(Date);
    });
  });

  describe('getImportanceDistribution', () => {
    it('应该正确统计重要性分布', () => {
      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '高重要性',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date(),
            factType: 'preference',
            importance: 1.0,
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 10,
        },
        {
          id: 'mem_2',
          content: '中等重要性',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date(),
            factType: 'entity',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 3,
        },
        {
          id: 'mem_3',
          content: '低重要性',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
            factType: 'event',
          },
          createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
          updatedAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
          accessCount: 0,
        },
      ];

      const distribution = lifecycleManager.getImportanceDistribution(memories);

      expect(distribution.high).toBeGreaterThan(0);
      expect(distribution.medium).toBeGreaterThan(0);
      expect(distribution.low).toBeGreaterThan(0);
      expect(distribution.average).toBeGreaterThan(0);
      expect(distribution.average).toBeLessThanOrEqual(1);
    });

    it('应该处理空记忆列表', () => {
      const distribution = lifecycleManager.getImportanceDistribution([]);

      expect(distribution.high).toBe(0);
      expect(distribution.medium).toBe(0);
      expect(distribution.low).toBe(0);
      expect(distribution.average).toBe(0);
    });
  });

  describe('自定义配置', () => {
    it('应该支持自定义权重配置', () => {
      const customManager = new LifecycleManager({
        weights: {
          accessScore: 0.5,
          recencyScore: 0.2,
          typeScore: 0.2,
          explicitScore: 0.1,
        },
      });

      const memory: Memory = {
        id: 'mem_1',
        content: '测试记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 10,
      };

      const importance = customManager.calculateImportance(memory);
      expect(importance).toBeGreaterThan(0);
    });

    it('应该支持自定义衰减半衰期', () => {
      const customManager = new LifecycleManager({
        decayHalfLife: 60, // 60天半衰期
      });

      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 60);

      const memory: Memory = {
        id: 'mem_1',
        content: '60天前的记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: oldDate,
        },
        createdAt: oldDate,
        updatedAt: oldDate,
        accessCount: 0,
      };

      const importance = customManager.calculateImportance(memory);
      // 60天后应该衰减到约 0.5 的新鲜度
      expect(importance).toBeGreaterThan(0.1);
      expect(importance).toBeLessThan(0.3);
    });
  });
});
