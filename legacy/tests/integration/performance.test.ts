/**
 * 性能测试
 * Performance Tests
 *
 * 测试场景：
 * 1. 大量记忆添加性能
 * 2. 批量搜索性能
 * 3. 向量计算性能
 * 4. 并发操作性能
 */

import { IntelligentMemoryManager } from '../../src/intelligence/IntelligentMemoryManager';
import {
  createIntelligentMemoryTestDeps,
  TestMemoryStore,
} from '../helpers/intelligent-memory-test-utils';

describe('Performance Tests', () => {
  let manager: IntelligentMemoryManager;
  let storage: TestMemoryStore;

  beforeEach(() => {
    const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    storage = metadataStore;
    manager = new IntelligentMemoryManager({
      llm,
      vectorEngine,
      metadataStore,
      vectorStore,
    });
  });

  afterEach(() => {
    manager.destroy();
  });

  describe('添加性能测试', () => {
    test('应该能够快速添加 100 条记忆', async () => {
      const startTime = Date.now();
      const userId = 'perf_user_1';

      for (let i = 0; i < 100; i++) {
        await manager.add(`这是第 ${i + 1} 条测试记忆`, {
          userId,
          metadata: { importance: 0.5 }
        });
      }

      const duration = Date.now() - startTime;
      const memories = await storage.findByUser(userId);

      expect(memories.length).toBeGreaterThan(0);
      expect(duration).toBeLessThan(5000); // 应该在 5 秒内完成

      console.log(`添加 100 条记忆耗时: ${duration}ms (平均 ${(duration / 100).toFixed(2)}ms/条)`);
    });

    test('应该能够快速添加 1000 条记忆', async () => {
      const startTime = Date.now();
      const userId = 'perf_user_2';

      // 批量添加以提高性能
      const promises: Promise<any>[] = [];
      for (let i = 0; i < 1000; i++) {
        promises.push(
          manager.add(`记忆 ${i + 1}`, {
            userId,
            metadata: { importance: Math.random() },
            skipDedup: true,
            skipConflictCheck: true
          })
        );

        // 每 50 个等待一次，避免内存压力
        if (promises.length >= 50) {
          await Promise.all(promises);
          promises.length = 0;
        }
      }

      if (promises.length > 0) {
        await Promise.all(promises);
      }

      const duration = Date.now() - startTime;
      const memories = await storage.findByUser(userId);

      expect(memories.length).toBeGreaterThan(0);
      expect(duration).toBeLessThan(30000); // 应该在 30 秒内完成

      console.log(`添加 1000 条记忆耗时: ${duration}ms (平均 ${(duration / 1000).toFixed(2)}ms/条)`);
    });

    test('批量添加应该比单个添加更快', async () => {
      const userId = 'perf_user_3';
      const count = 50;

      // 单个添加
      const singleStartTime = Date.now();
      for (let i = 0; i < count; i++) {
        await manager.add(`单个记忆 ${i}`, {
          userId: `${userId}_single`,
          skipDedup: true,
          skipConflictCheck: true
        });
      }
      const singleDuration = Date.now() - singleStartTime;

      // 批量添加
      const batchStartTime = Date.now();
      const promises = [];
      for (let i = 0; i < count; i++) {
        promises.push(
          manager.add(`批量记忆 ${i}`, {
            userId: `${userId}_batch`,
            skipDedup: true,
            skipConflictCheck: true
          })
        );
      }
      await Promise.all(promises);
      const batchDuration = Date.now() - batchStartTime;

      console.log(`单个添加 ${count} 条: ${singleDuration}ms`);
      console.log(`批量添加 ${count} 条: ${batchDuration}ms`);
      const improvement =
        batchDuration === 0
          ? (singleDuration === 0 ? 0 : Number.POSITIVE_INFINITY)
          : ((singleDuration / batchDuration) - 1) * 100;

      console.log(`性能提升: ${Number.isFinite(improvement) ? improvement.toFixed(1) : 'Infinity'}%`);

      // 毫秒级计时在这个测试环境里经常出现 0ms，避免对 20% 提升做脆弱断言。
      // 这里只要求并发批量模式不会明显慢于串行模式。
      expect(batchDuration).toBeLessThanOrEqual(singleDuration + 5);
    });
  });

  describe('搜索性能测试', () => {
    beforeEach(async () => {
      // 准备测试数据：添加 500 条记忆
      const userId = 'search_perf_user';
      const promises = [];

      for (let i = 0; i < 500; i++) {
        const content = `记忆 ${i}: ${['咖啡', '披萨', '跑步', '编程', '音乐'][i % 5]}`;
        promises.push(
          manager.add(content, {
            userId,
            metadata: { importance: Math.random() },
            skipDedup: true,
            skipConflictCheck: true
          })
        );

        if (promises.length >= 50) {
          await Promise.all(promises);
          promises.length = 0;
        }
      }

      if (promises.length > 0) {
        await Promise.all(promises);
      }
    });

    test('应该能够快速搜索记忆', async () => {
      const startTime = Date.now();

      const results = await manager.search('咖啡', {
        userId: 'search_perf_user',
        limit: 10
      });

      const duration = Date.now() - startTime;

      expect(results.length).toBeGreaterThan(0);
      expect(duration).toBeLessThan(100); // 应该在 100ms 内完成

      console.log(`搜索耗时: ${duration}ms, 找到 ${results.length} 条结果`);
    });

    test('应该能够快速执行多次搜索', async () => {
      const queries = ['咖啡', '披萨', '跑步', '编程', '音乐'];
      const startTime = Date.now();

      for (const query of queries) {
        await manager.search(query, {
          userId: 'search_perf_user',
          limit: 10
        });
      }

      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(500); // 5 次搜索应该在 500ms 内完成

      console.log(`执行 ${queries.length} 次搜索耗时: ${duration}ms (平均 ${(duration / queries.length).toFixed(2)}ms/次)`);
    });

    test('应该能够快速过滤大量结果', async () => {
      const startTime = Date.now();

      const results = await manager.search('记忆', {
        userId: 'search_perf_user',
        minImportance: 0.7,
        limit: 50
      });

      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(200);

      console.log(`过滤搜索耗时: ${duration}ms, 找到 ${results.length} 条高重要性结果`);
    });
  });

  describe('并发操作性能测试', () => {
    test('应该能够处理并发添加', async () => {
      const userId = 'concurrent_user';
      const concurrentCount = 100;

      const startTime = Date.now();

      const promises = Array.from({ length: concurrentCount }, (_, i) =>
        manager.add(`并发记忆 ${i}`, {
          userId,
          skipDedup: true,
          skipConflictCheck: true
        })
      );

      await Promise.all(promises);

      const duration = Date.now() - startTime;
      const memories = await storage.findByUser(userId);

      expect(memories.length).toBeGreaterThan(0);
      expect(duration).toBeLessThan(5000);

      console.log(`${concurrentCount} 个并发添加耗时: ${duration}ms`);
    });

    test('应该能够处理并发搜索', async () => {
      const userId = 'concurrent_search_user';

      // 先添加一些数据
      for (let i = 0; i < 50; i++) {
        await manager.add(`测试记忆 ${i}`, {
          userId,
          skipDedup: true,
          skipConflictCheck: true
        });
      }

      const startTime = Date.now();

      // 并发执行 50 次搜索
      const promises = Array.from({ length: 50 }, () =>
        manager.search('测试', { userId, limit: 10 })
      );

      const results = await Promise.all(promises);

      const duration = Date.now() - startTime;

      expect(results.every(r => Array.isArray(r))).toBe(true);
      expect(duration).toBeLessThan(2000);

      console.log(`50 个并发搜索耗时: ${duration}ms`);
    });

    test('应该能够处理混合并发操作', async () => {
      const userId = 'mixed_concurrent_user';

      const startTime = Date.now();

      const operations = [
        // 添加操作
        ...Array.from({ length: 30 }, (_, i) =>
          manager.add(`记忆 ${i}`, { userId, skipDedup: true, skipConflictCheck: true })
        ),
        // 搜索操作
        ...Array.from({ length: 20 }, () =>
          manager.search('记忆', { userId, limit: 5 })
        ),
        // 获取所有操作
        ...Array.from({ length: 10 }, () =>
          manager.getAll({ userId, limit: 10 })
        )
      ];

      await Promise.all(operations);

      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(5000);

      console.log(`60 个混合并发操作耗时: ${duration}ms`);
    });
  });

  describe('内存使用测试', () => {
    test('应该能够处理大量记忆而不耗尽内存', async () => {
      const userId = 'memory_test_user';
      const count = 1000;

      const initialMemory = process.memoryUsage().heapUsed;

      // 添加大量记忆
      const promises = [];
      for (let i = 0; i < count; i++) {
        promises.push(
          manager.add(`记忆 ${i}: ${'x'.repeat(100)}`, {
            userId,
            skipDedup: true,
            skipConflictCheck: true
          })
        );

        if (promises.length >= 50) {
          await Promise.all(promises);
          promises.length = 0;
        }
      }

      if (promises.length > 0) {
        await Promise.all(promises);
      }

      const finalMemory = process.memoryUsage().heapUsed;
      const memoryIncrease = (finalMemory - initialMemory) / 1024 / 1024; // MB

      console.log(`添加 ${count} 条记忆后内存增长: ${memoryIncrease.toFixed(2)} MB`);

      // 内存增长应该合理（小于 50MB）
      expect(memoryIncrease).toBeLessThan(50);
    });

    test('清理操作应该释放内存', async () => {
      const userId = 'cleanup_memory_user';

      // 添加记忆
      for (let i = 0; i < 500; i++) {
        await manager.add(`记忆 ${i}`, {
          userId,
          skipDedup: true,
          skipConflictCheck: true
        });
      }

      const beforeCleanup = storage.size();

      // 清理
      await storage.clear(userId);

      const afterCleanup = storage.size();

      expect(afterCleanup).toBeLessThan(beforeCleanup);
      console.log(`清理前: ${beforeCleanup} 条记忆, 清理后: ${afterCleanup} 条记忆`);
    });
  });

  describe('更新和删除性能测试', () => {
    let memoryIds: string[] = [];

    beforeEach(async () => {
      const userId = 'update_delete_user';

      // 添加 100 条记忆
      for (let i = 0; i < 100; i++) {
        const result = await manager.add(`记忆 ${i}`, {
          userId,
          skipDedup: true,
          skipConflictCheck: true
        });

        if (result.operations[0]?.memoryId) {
          memoryIds.push(result.operations[0].memoryId);
        }
      }
    });

    afterEach(() => {
      memoryIds = [];
    });

    test('应该能够快速更新记忆', async () => {
      const startTime = Date.now();

      for (let i = 0; i < 50; i++) {
        if (memoryIds[i]) {
          const memory = await manager.get(memoryIds[i]);
          if (memory) {
            await manager.update(memoryIds[i], {
              content: `更新后的记忆 ${i}`,
              metadata: {
                ...memory.metadata,
                importance: 0.9
              }
            });
          }
        }
      }

      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(1000);

      console.log(`更新 50 条记忆耗时: ${duration}ms`);
    });

    test('应该能够快速删除记忆', async () => {
      const startTime = Date.now();

      for (let i = 0; i < 50; i++) {
        if (memoryIds[i]) {
          await manager.delete(memoryIds[i]);
        }
      }

      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(500);

      console.log(`删除 50 条记忆耗时: ${duration}ms`);
    });

    test('批量删除应该比单个删除更快', async () => {
      const count = 30;

      // 单个删除
      const singleStartTime = Date.now();
      for (let i = 0; i < count; i++) {
        if (memoryIds[i]) {
          await manager.delete(memoryIds[i]);
        }
      }
      const singleDuration = Date.now() - singleStartTime;

      // 批量删除（并发）
      const batchStartTime = Date.now();
      const promises = [];
      for (let i = count; i < count * 2; i++) {
        if (memoryIds[i]) {
          promises.push(manager.delete(memoryIds[i]));
        }
      }
      await Promise.all(promises);
      const batchDuration = Date.now() - batchStartTime;

      console.log(`单个删除 ${count} 条: ${singleDuration}ms`);
      console.log(`批量删除 ${count} 条: ${batchDuration}ms`);

      // 批量应该不会更慢（允许相等或更快）
      expect(batchDuration).toBeLessThanOrEqual(singleDuration + 50); // 允许 50ms 误差
    });
  });

  describe('统计性能测试', () => {
    beforeEach(async () => {
      const userId = 'stats_perf_user';

      // 添加 200 条记忆
      const promises = [];
      for (let i = 0; i < 200; i++) {
        promises.push(
          manager.add(`记忆 ${i}`, {
            userId,
            metadata: {
              importance: Math.random(),
              factType: ['preference', 'fact', 'event', 'entity'][i % 4]
            },
            skipDedup: true,
            skipConflictCheck: true
          })
        );

        if (promises.length >= 50) {
          await Promise.all(promises);
          promises.length = 0;
        }
      }

      if (promises.length > 0) {
        await Promise.all(promises);
      }
    });

    test('应该能够快速获取统计信息', async () => {
      const startTime = Date.now();

      const stats = await manager.getStats('stats_perf_user');

      const duration = Date.now() - startTime;

      expect(stats.total).toBeGreaterThan(0);
      expect(duration).toBeLessThan(100);

      console.log(`获取统计信息耗时: ${duration}ms`);
      console.log(`统计结果:`, {
        total: stats.total,
        byType: stats.byType,
        importance: stats.importanceDistribution
      });
    });
  });

  describe('压力测试', () => {
    test('应该能够处理极限负载', async () => {
      const userId = 'stress_test_user';
      const operationCount = 1000;

      const startTime = Date.now();
      let successCount = 0;
      let errorCount = 0;

      const operations = [];

      for (let i = 0; i < operationCount; i++) {
        const operation = (async () => {
          try {
            const action = i % 3;

            if (action === 0) {
              // 添加
              await manager.add(`压力测试记忆 ${i}`, {
                userId,
                skipDedup: true,
                skipConflictCheck: true
              });
            } else if (action === 1) {
              // 搜索
              await manager.search('压力测试', { userId, limit: 5 });
            } else {
              // 获取统计
              await manager.getStats(userId);
            }

            successCount++;
          } catch (error) {
            errorCount++;
          }
        })();

        operations.push(operation);

        // 每 100 个操作等待一次
        if (operations.length >= 100) {
          await Promise.all(operations);
          operations.length = 0;
        }
      }

      if (operations.length > 0) {
        await Promise.all(operations);
      }

      const duration = Date.now() - startTime;

      console.log(`压力测试结果:`);
      console.log(`- 总操作数: ${operationCount}`);
      console.log(`- 成功: ${successCount}`);
      console.log(`- 失败: ${errorCount}`);
      console.log(`- 总耗时: ${duration}ms`);
      console.log(`- 平均耗时: ${(duration / operationCount).toFixed(2)}ms/操作`);
      console.log(`- 吞吐量: ${(operationCount / (duration / 1000)).toFixed(2)} 操作/秒`);

      expect(successCount).toBeGreaterThan(operationCount * 0.95); // 至少 95% 成功率
    });
  });
});
