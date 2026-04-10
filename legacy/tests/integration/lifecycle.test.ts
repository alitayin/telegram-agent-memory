/**
 * 生命周期管理集成测试
 * Lifecycle Management Integration Tests
 *
 * 测试场景：
 * 1. 重要性评分：多因素计算
 * 2. 访问追踪：记录访问统计
 * 3. 自动过期：基于年龄、重要性、访问次数
 * 4. 清理机制：归档和删除
 */

import { LifecycleManager, ExpirationOptions, CleanupResult } from '../../src/intelligence/LifecycleManager';
import { Memory } from '../../src/core/types';

describe('Lifecycle Management Integration Tests', () => {
  let lifecycleManager: LifecycleManager;

  beforeEach(() => {
    lifecycleManager = new LifecycleManager({
      weights: {
        accessScore: 0.3,
        recencyScore: 0.3,
        typeScore: 0.2,
        explicitScore: 0.2
      },
      decayHalfLife: 30,
      maxAccessCount: 10
    });
  });

  describe('重要性评分测试', () => {
    test('应该正确计算新记忆的重要性', () => {
      const memory: Memory = {
        id: 'mem_1',
        content: '用户喜欢咖啡',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          factType: 'preference',
          importance: 0.8,
          timestamp: new Date()
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 0
      };

      const importance = lifecycleManager.calculateImportance(memory);

      // 新记忆：访问0次(0), 时间新鲜(0.3), 偏好类型(0.2), 显式标记(0.16)
      expect(importance).toBeGreaterThan(0.6);
      expect(importance).toBeLessThan(0.8);
    });

    test('应该给高访问频率的记忆更高评分', () => {
      const lowAccessMemory: Memory = {
        id: 'mem_1',
        content: '测试内容',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          factType: 'fact',
          importance: 0.5,
          timestamp: new Date()
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 1
      };

      const highAccessMemory: Memory = {
        ...lowAccessMemory,
        id: 'mem_2',
        accessCount: 10
      };

      const lowScore = lifecycleManager.calculateImportance(lowAccessMemory);
      const highScore = lifecycleManager.calculateImportance(highAccessMemory);

      expect(highScore).toBeGreaterThan(lowScore);
      expect(highScore - lowScore).toBeCloseTo(0.27, 1); // 9次访问差异 * 0.3权重
    });

    test('应该给不同类型的记忆不同权重', () => {
      const baseMemory: Memory = {
        id: 'mem_1',
        content: '测试内容',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          importance: 0.5,
          timestamp: new Date()
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 5
      };

      const preferenceMemory = { ...baseMemory, metadata: { ...baseMemory.metadata, factType: 'preference' } };
      const eventMemory = { ...baseMemory, metadata: { ...baseMemory.metadata, factType: 'event' } };

      const preferenceScore = lifecycleManager.calculateImportance(preferenceMemory);
      const eventScore = lifecycleManager.calculateImportance(eventMemory);

      // preference (1.0) 应该比 event (0.6) 得分高
      expect(preferenceScore).toBeGreaterThan(eventScore);
    });

    test('应该随时间衰减重要性', async () => {
      const oldDate = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000); // 60天前
      const newDate = new Date();

      const oldMemory: Memory = {
        id: 'mem_1',
        content: '旧记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          factType: 'fact',
          importance: 0.5,
          timestamp: oldDate
        },
        createdAt: oldDate,
        updatedAt: oldDate,
        accessCount: 5
      };

      const newMemory: Memory = {
        ...oldMemory,
        id: 'mem_2',
        content: '新记忆',
        createdAt: newDate,
        updatedAt: newDate,
        metadata: {
          ...oldMemory.metadata,
          timestamp: newDate
        }
      };

      const oldScore = lifecycleManager.calculateImportance(oldMemory);
      const newScore = lifecycleManager.calculateImportance(newMemory);

      expect(newScore).toBeGreaterThan(oldScore);
    });
  });

  describe('访问追踪测试', () => {
    test('应该正确追踪记忆访问', async () => {
      const memoryId = 'mem_1';

      await lifecycleManager.trackAccess(memoryId);
      await lifecycleManager.trackAccess(memoryId);
      await lifecycleManager.trackAccess(memoryId);

      const stats = lifecycleManager.getAccessStats(memoryId);

      expect(stats).not.toBeNull();
      expect(stats!.count).toBe(3);
      expect(stats!.lastAccess).toBeInstanceOf(Date);
    });

    test('应该为不同记忆独立追踪', async () => {
      await lifecycleManager.trackAccess('mem_1');
      await lifecycleManager.trackAccess('mem_1');
      await lifecycleManager.trackAccess('mem_2');

      const stats1 = lifecycleManager.getAccessStats('mem_1');
      const stats2 = lifecycleManager.getAccessStats('mem_2');

      expect(stats1!.count).toBe(2);
      expect(stats2!.count).toBe(1);
    });

    test('应该能够清空访问追踪器', async () => {
      await lifecycleManager.trackAccess('mem_1');
      lifecycleManager.clearAccessTracker();

      const stats = lifecycleManager.getAccessStats('mem_1');
      expect(stats).toBeNull();
    });
  });

  describe('过期判断测试', () => {
    test('应该根据年龄判断过期', () => {
      const oldDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000); // 100天前

      const oldMemory: Memory = {
        id: 'mem_1',
        content: '旧记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: oldDate
        },
        createdAt: oldDate,
        updatedAt: oldDate,
        accessCount: 0
      };

      const shouldExpire = lifecycleManager.shouldExpire(oldMemory, { maxAge: 90 });
      expect(shouldExpire).toBe(true);
    });

    test('应该根据重要性判断过期', () => {
      const lowImportanceMemory: Memory = {
        id: 'mem_1',
        content: '低重要性记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          factType: 'event',
          importance: 0.1,
          timestamp: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
        },
        createdAt: new Date(),
        updatedAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
        accessCount: 0
      };

      const shouldExpire = lifecycleManager.shouldExpire(lowImportanceMemory, { minImportance: 0.3 });
      expect(shouldExpire).toBe(true);
    });

    test('应该根据访问次数判断过期', () => {
      const unvisitedMemory: Memory = {
        id: 'mem_1',
        content: '未访问记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date()
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 0
      };

      const shouldExpire = lifecycleManager.shouldExpire(unvisitedMemory, { minAccessCount: 1 });
      expect(shouldExpire).toBe(true);
    });

    test('应该综合多个条件判断过期', () => {
      const memory: Memory = {
        id: 'mem_1',
        content: '测试记忆',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          factType: 'event',
          importance: 0.2,
          timestamp: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000)
        },
        createdAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
        updatedAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
        accessCount: 0
      };

      const options: ExpirationOptions = {
        maxAge: 90,
        minImportance: 0.3,
        minAccessCount: 1
      };

      const shouldExpire = lifecycleManager.shouldExpire(memory, options);
      expect(shouldExpire).toBe(true);
    });
  });

  describe('批量过期检测测试', () => {
    test('应该正确识别过期记忆列表', () => {
      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '新鲜记忆',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            factType: 'preference',
            importance: 0.9,
            timestamp: new Date()
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 10
        },
        {
          id: 'mem_2',
          content: '过期记忆',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            factType: 'event',
            importance: 0.1,
            timestamp: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000)
          },
          createdAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          updatedAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          accessCount: 0
        },
        {
          id: 'mem_3',
          content: '中等记忆',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            factType: 'fact',
            importance: 0.5,
            timestamp: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
          },
          createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          updatedAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          accessCount: 3
        }
      ];

      const expired = lifecycleManager.getExpiredMemories(memories, {
        maxAge: 90,
        minImportance: 0.3
      });

      expect(expired.length).toBe(1);
      expect(expired[0].id).toBe('mem_2');
    });
  });

  describe('清理操作测试', () => {
    test('应该正确执行清理操作', async () => {
      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '高重要性记忆',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            factType: 'preference',
            importance: 0.8,
            timestamp: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000)
          },
          createdAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          updatedAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          accessCount: 5
        },
        {
          id: 'mem_2',
          content: '低重要性记忆',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            factType: 'event',
            importance: 0.05,
            timestamp: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000)
          },
          createdAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          updatedAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          accessCount: 0
        }
      ];

      const archived: Memory[] = [];
      const deleted: Memory[] = [];

      const result = await lifecycleManager.cleanup(
        memories,
        { maxAge: 90 },
        async (memory) => { archived.push(memory); },
        async (memory) => { deleted.push(memory); }
      );

      expect(result.processed).toBe(2);
      expect(archived.length + deleted.length).toBe(2);
      // 验证至少有处理动作
      expect(result.archived + result.deleted).toBe(2);
    });

    test('应该计算释放的空间', async () => {
      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '过期记忆',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            importance: 0.05,
            timestamp: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000)
          },
          createdAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          updatedAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          accessCount: 0
        }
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

  describe('重要性分布统计测试', () => {
    test('应该正确计算重要性分布', () => {
      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '高重要性',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            factType: 'preference',
            importance: 0.9,
            timestamp: new Date()
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 10
        },
        {
          id: 'mem_2',
          content: '中重要性',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            factType: 'fact',
            importance: 0.5,
            timestamp: new Date()
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 5
        },
        {
          id: 'mem_3',
          content: '低重要性',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            factType: 'event',
            importance: 0.2,
            timestamp: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
          },
          createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
          updatedAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
          accessCount: 0
        }
      ];

      const distribution = lifecycleManager.getImportanceDistribution(memories);

      expect(distribution.high).toBeGreaterThanOrEqual(1);   // >= 0.7
      expect(distribution.medium).toBeGreaterThanOrEqual(0); // 0.4 - 0.7
      expect(distribution.low).toBeGreaterThanOrEqual(0);    // < 0.4
      expect(distribution.high + distribution.medium + distribution.low).toBe(3);
      expect(distribution.average).toBeGreaterThan(0);
      expect(distribution.average).toBeLessThan(1);
    });
  });

  describe('访问统计应用测试', () => {
    test('应该将访问统计应用到记忆列表', async () => {
      const memories: Memory[] = [
        {
          id: 'mem_1',
          content: '记忆1',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date()
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 0
        },
        {
          id: 'mem_2',
          content: '记忆2',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date()
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          accessCount: 2
        }
      ];

      // 追踪访问
      await lifecycleManager.trackAccess('mem_1');
      await lifecycleManager.trackAccess('mem_1');
      await lifecycleManager.trackAccess('mem_2');

      // 应用统计
      const updated = lifecycleManager.applyAccessStats(memories);

      expect(updated[0].accessCount).toBe(2); // 0 + 2
      expect(updated[1].accessCount).toBe(3); // 2 + 1
      expect(updated[0].lastAccessedAt).toBeInstanceOf(Date);
    });
  });
});
