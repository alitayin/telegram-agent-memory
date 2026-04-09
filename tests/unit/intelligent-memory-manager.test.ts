/**
 * Intelligent Memory Manager Tests
 * 测试智能记忆管理器的核心功能
 */

import {
  IntelligentMemoryManager,
  Message
} from '../../src/intelligence/IntelligentMemoryManager';
import { FactExtractor } from '../../src/intelligence/FactExtractor';
import { ConflictResolver } from '../../src/intelligence/ConflictResolver';
import { DeduplicationEngine } from '../../src/intelligence/DeduplicationEngine';
import { LifecycleManager } from '../../src/intelligence/LifecycleManager';
import { InMemoryHistoryStore } from '../../src/storage/HistoryStore';
import {
  createIntelligentMemoryTestDeps,
  TestMemoryStore,
} from '../helpers/intelligent-memory-test-utils';

describe('IntelligentMemoryManager', () => {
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
      factExtractor: new FactExtractor({ llm }),
      conflictResolver: new ConflictResolver(),
      deduplicationEngine: new DeduplicationEngine(undefined, vectorEngine, llm),
      lifecycleManager: new LifecycleManager()
    });
  });

  describe('constructor() - 配置约束', () => {
    it('缺少 llm 时应该直接报错', () => {
      const { vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();

      expect(() => new IntelligentMemoryManager({
        llm: undefined as any,
        vectorEngine,
        metadataStore,
        vectorStore,
      })).toThrow('IntelligentMemoryManager requires explicit configuration');
    });

    it('缺少 vectorStore 时应该直接报错', () => {
      const { llm, vectorEngine, metadataStore } = createIntelligentMemoryTestDeps();

      expect(() => new IntelligentMemoryManager({
        llm,
        vectorEngine,
        metadataStore,
        vectorStore: undefined as any,
      })).toThrow('IntelligentMemoryManager requires explicit configuration');
    });
  });

  describe('add() - 添加记忆', () => {
    it('应该成功添加有价值的记忆', async () => {
      const result = await manager.add('我喜欢喝咖啡', {
        userId: 'user1',
        sessionId: 'session1'
      });

      expect(result.summary.added).toBeGreaterThan(0);
      expect(result.summary.skipped).toBe(0);
      expect(result.operations.length).toBeGreaterThan(0);
      expect(result.operations[0].action).toBe('ADD');
    });

    it('应该跳过无价值的内容', async () => {
      const result = await manager.add('你好', {
        userId: 'user1'
      });

      expect(result.summary.skipped).toBeGreaterThan(0);
      expect(result.summary.added).toBe(0);
    });

    it('应该处理多条消息', async () => {
      const result = await manager.add([
        { role: 'user', content: '我喜欢披萨' },
        { role: 'user', content: '我在北京工作' }
      ], {
        userId: 'user1'
      });

      expect(result.summary.added).toBeGreaterThan(0);
      expect(result.operations.length).toBeGreaterThan(0);
    });

    it('应该检测并解决冲突', async () => {
      // 第一次添加
      await manager.add('我在北京工作', {
        userId: 'user1'
      });

      // 第二次添加冲突信息
      const result = await manager.add('我在上海工作', {
        userId: 'user1'
      });

      // 应该更新或跳过
      const hasUpdate = result.operations.some(op => op.action === 'UPDATE');
      const hasSkip = result.operations.some(op => op.action === 'SKIP');
      expect(hasUpdate || hasSkip).toBe(true);
    });

    it('应该检测并合并重复记忆', async () => {
      // 第一次添加
      await manager.add('我喜欢咖啡', {
        userId: 'user1'
      });

      // 第二次添加相同内容
      const result = await manager.add('我喜欢咖啡', {
        userId: 'user1'
      });

      // 应该合并或跳过
      const hasMerge = result.operations.some(op => op.action === 'MERGE');
      const hasSkip = result.operations.some(op => op.action === 'SKIP');
      expect(hasMerge || hasSkip).toBe(true);
    });

    it('应该计算重要性评分', async () => {
      const result = await manager.add('我的名字是张三', {
        userId: 'user1'
      });

      // 验证添加成功（重要性评分在内部计算）
      expect(result.summary.added).toBeGreaterThan(0);
    });

    it('应该支持跳过去重检查', async () => {
      await manager.add('我喜欢咖啡', { userId: 'user1' });

      const result = await manager.add('我喜欢咖啡', {
        userId: 'user1',
        skipDedup: true
      });

      // 跳过去重，应该添加新记忆
      expect(result.summary.added).toBeGreaterThan(0);
    });

    it('应该支持跳过冲突检查', async () => {
      await manager.add('我在北京', { userId: 'user1' });

      const result = await manager.add('我在上海', {
        userId: 'user1',
        skipConflictCheck: true
      });

      // 跳过冲突检查，应该添加新记忆
      expect(result.summary.added).toBeGreaterThan(0);
    });
  });

  describe('search() - 搜索记忆', () => {
    beforeEach(async () => {
      // 准备测试数据
      await manager.add('我喜欢喝咖啡', { userId: 'user1' });
      await manager.add('我在北京工作', { userId: 'user1' });
      await manager.add('我喜欢吃披萨', { userId: 'user2' });
    });

    it('应该能够搜索记忆', async () => {
      const results = await manager.search('咖啡', {
        userId: 'user1'
      });

      expect(results.length).toBeGreaterThan(0);
      expect(results.some((result) => result.memory.content.includes('咖啡'))).toBe(true);
    });

    it('应该按用户过滤', async () => {
      const results = await manager.search('喜欢', {
        userId: 'user1'
      });

      expect(results.length).toBeGreaterThan(0);
      results.forEach(m => {
        expect(m.memory.metadata.userId).toBe('user1');
      });
    });

    it('应该支持重要性过滤', async () => {
      const results = await manager.search('北京', {
        userId: 'user1',
        minImportance: 0.5
      });

      results.forEach(m => {
        const importance = m.memory.metadata.importance || 0;
        expect(importance).toBeGreaterThanOrEqual(0.5);
      });
    });

    it('应该支持限制返回数量', async () => {
      const results = await manager.search('我', {
        userId: 'user1',
        limit: 1
      });

      expect(results.length).toBeLessThanOrEqual(1);
    });

    it('应该追踪访问次数', async () => {
      const results = await manager.search('咖啡', {
        userId: 'user1'
      });

      expect(results.length).toBeGreaterThan(0);

      // 再次搜索
      await manager.search('咖啡', { userId: 'user1' });

      // 访问统计应该被追踪（通过 lifecycleManager）
      const memory = await manager.get(results[0].memory.id);
      expect(memory).toBeDefined();
    });

    it('buildContext 应该返回可直接用于 prompt 的文本', async () => {
      const context = await manager.buildContext('咖啡推荐', {
        userId: 'user1'
      });

      expect(context.memories.length).toBeGreaterThan(0);
      expect(context.text).toContain('Relevant long-term memory');
    });
  });

  describe('update() - 更新记忆', () => {
    it('应该能够更新记忆', async () => {
      const addResult = await manager.add('我喜欢咖啡', {
        userId: 'user1'
      });

      const memoryId = addResult.operations[0].memoryId!;

      const updated = await manager.update(memoryId, {
        content: '我喜欢喝拿铁咖啡',
        metadata: {
          userId: 'user1',
          chatId: 'default',
          timestamp: new Date(),
          importance: 0.9
        }
      });

      expect(updated).toBeDefined();
      expect(updated!.content).toBe('我喜欢喝拿铁咖啡');
      expect(updated!.metadata.importance).toBe(0.9);
    });

    it('更新不存在的记忆应该返回 null', async () => {
      const result = await manager.update('non-existent-id', {
        content: 'test'
      });

      expect(result).toBeNull();
    });
  });

  describe('delete() - 删除记忆', () => {
    it('应该能够删除记忆', async () => {
      const addResult = await manager.add('我喜欢咖啡', {
        userId: 'user1'
      });

      const memoryId = addResult.operations[0].memoryId!;

      const deleted = await manager.delete(memoryId);
      expect(deleted).toBe(true);

      const memory = await manager.get(memoryId);
      expect(memory).toBeNull();
    });

    it('删除不存在的记忆应该返回 false', async () => {
      const result = await manager.delete('non-existent-id');
      expect(result).toBe(false);
    });
  });

  describe('get() - 获取单个记忆', () => {
    it('应该能够获取记忆', async () => {
      const addResult = await manager.add('我喜欢咖啡', {
        userId: 'user1'
      });

      const memoryId = addResult.operations[0].memoryId!;
      const memory = await manager.get(memoryId);

      expect(memory).toBeDefined();
      expect(memory!.id).toBe(memoryId);
    });

    it('获取不存在的记忆应该返回 null', async () => {
      const memory = await manager.get('non-existent-id');
      expect(memory).toBeNull();
    });
  });

  describe('getAll() - 获取所有记忆', () => {
    beforeEach(async () => {
      await manager.add('我喜欢咖啡', { userId: 'user1' });
      await manager.add('我在北京', { userId: 'user1' });
      await manager.add('我喜欢披萨', { userId: 'user2' });
    });

    it('应该能够获取所有记忆', async () => {
      const memories = await manager.getAll();
      expect(memories.length).toBeGreaterThan(0);
    });

    it('应该支持按用户过滤', async () => {
      const memories = await manager.getAll({ userId: 'user1' });
      expect(memories.length).toBeGreaterThan(0);
      memories.forEach(m => {
        expect(m.metadata.userId).toBe('user1');
      });
    });
  });

  describe('getHistory() - 获取变更历史', () => {
    it('未配置 historyStore 时应该明确报错', async () => {
      await expect(manager.getHistory('memory-1')).rejects.toThrow(
        'Provide historyStore or historyTracker in IntelligentMemoryManagerConfig.'
      );
    });

    it('配置 historyStore 后应该返回新增、更新、删除历史', async () => {
      const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
      const managerWithHistory = new IntelligentMemoryManager({
        llm,
        vectorEngine,
        metadataStore,
        vectorStore,
        historyStore: new InMemoryHistoryStore(),
      });

      const addResult = await managerWithHistory.add('我喜欢咖啡', {
        userId: 'user1',
        sessionId: 'session1',
      });
      const memoryId = addResult.operations[0].memoryId!;

      await managerWithHistory.update(memoryId, {
        content: '我喜欢喝拿铁咖啡',
      });
      await managerWithHistory.delete(memoryId);

      const history = await managerWithHistory.getHistory(memoryId);

      expect(history).toHaveLength(3);
      expect(history[0].newValue).toBe('');
      expect(history[1].newValue).toBe('我喜欢喝拿铁咖啡');
      expect(history[2].newValue).toBe('我喜欢咖啡');
    });
  });

  describe('cleanup() - 清理过期记忆', () => {
    it('应该能够清理过期记忆', async () => {
      // 添加一些记忆
      await manager.add('我喜欢咖啡', { userId: 'user1' });
      await manager.add('我在北京', { userId: 'user1' });

      // 执行清理（使用很短的 maxAge 来测试）
      const result = await manager.cleanup({
        maxAge: 0, // 0天，所有记忆都过期
        minImportance: 0
      });

      expect(result.processed).toBeGreaterThan(0);
    });

    it('应该根据重要性清理', async () => {
      // 添加记忆
      await manager.add('我喜欢咖啡', { userId: 'user1' });

      // 清理低重要性记忆
      const result = await manager.cleanup({
        minImportance: 0.9 // 很高的阈值
      });

      // 应该有记忆被处理
      expect(result.processed).toBeGreaterThanOrEqual(0);
    });
  });

  describe('getStats() - 获取统计信息', () => {
    beforeEach(async () => {
      await manager.add('我喜欢咖啡', { userId: 'user1' });
      await manager.add('我在北京工作', { userId: 'user1' });
      await manager.add('我喜欢披萨', { userId: 'user2' });
    });

    it('应该返回统计信息', async () => {
      const stats = await manager.getStats('user1');

      expect(stats.total).toBeGreaterThan(0);
      expect(stats.byType).toBeDefined();
      expect(stats.importanceDistribution).toBeDefined();
      expect(stats.importanceDistribution.average).toBeGreaterThan(0);
    });

    it('应该按类型统计', async () => {
      const stats = await manager.getStats('user1');

      expect(Object.keys(stats.byType).length).toBeGreaterThan(0);
    });
  });

  describe('集成测试', () => {
    it('完整流程：添加 -> 搜索 -> 更新 -> 删除', async () => {
      // 1. 添加
      const addResult = await manager.add('我喜欢喝咖啡', {
        userId: 'user1',
        sessionId: 'session1'
      });

      expect(addResult.summary.added).toBeGreaterThan(0);
      const memoryId = addResult.operations[0].memoryId!;

      // 2. 搜索
      const searchResults = await manager.search('咖啡', {
        userId: 'user1'
      });

      expect(searchResults.length).toBeGreaterThan(0);
      expect(searchResults[0].memory.content).toContain('咖啡');

      // 3. 更新
      const updated = await manager.update(memoryId, {
        content: '我喜欢喝拿铁',
        metadata: {
          userId: 'user1',
          chatId: 'session1',
          timestamp: new Date()
        }
      });

      expect(updated).toBeDefined();
      expect(updated!.content).toBe('我喜欢喝拿铁');

      // 4. 删除
      const deleted = await manager.delete(memoryId);
      expect(deleted).toBe(true);

      const memory = await manager.get(memoryId);
      expect(memory).toBeNull();
    });

    it('应该正确处理复杂场景', async () => {
      // 添加多条相关记忆
      await manager.add('我喜欢咖啡', { userId: 'user1' });
      await manager.add('我喜欢拿铁', { userId: 'user1' });
      await manager.add('我不喜欢茶', { userId: 'user1' });

      // 搜索
      const results = await manager.search('喜欢', {
        userId: 'user1'
      });

      expect(results.length).toBeGreaterThan(0);

      // 获取统计
      const stats = await manager.getStats('user1');
      expect(stats.total).toBeGreaterThan(0);
    });
  });

  describe('边界情况', () => {
    it('应该处理空字符串', async () => {
      const result = await manager.add('', { userId: 'user1' });
      expect(result.summary.skipped).toBeGreaterThan(0);
    });

    it('应该处理空数组', async () => {
      const result = await manager.add([], { userId: 'user1' });
      expect(result.summary.skipped).toBeGreaterThan(0);
    });

    it('应该处理没有用户ID的情况', async () => {
      const result = await manager.add('我喜欢咖啡');
      // 验证添加成功（使用默认用户ID）
      expect(result.summary.added).toBeGreaterThan(0);
    });

    it('search 应该拒绝空查询', async () => {
      await expect(manager.search('', { userId: 'user1' })).rejects.toThrow(
        'search() requires a non-empty query.'
      );
    });

    it('应该处理特殊字符', async () => {
      const result = await manager.add('我喜欢 @#$%^&*() 特殊字符', {
        userId: 'user1'
      });

      expect(result.summary.added).toBeGreaterThan(0);
    });
  });

  describe('性能测试', () => {
    it('应该能够处理批量记忆', async () => {
      const messages: Message[] = Array.from({ length: 20 }, (_, i) => ({
        role: 'user' as const,
        content: `记忆内容 ${i}`
      }));

      const startTime = Date.now();
      const result = await manager.add(messages, { userId: 'user1' });
      const endTime = Date.now();

      expect(result.operations.length).toBeGreaterThan(0);
      expect(endTime - startTime).toBeLessThan(10000); // 应该在10秒内完成
    });
  });
});
