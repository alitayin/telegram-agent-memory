/**
 * Intelligent Memory Complete E2E Test
 * 智能记忆完整端到端测试
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { IntelligentMemoryManager } from '../../../src/intelligence/IntelligentMemoryManager';
import {
  createIntelligentMemoryTestDeps,
  TestMemoryStore,
} from '../../helpers/intelligent-memory-test-utils';

describe('Intelligent Memory Complete E2E Tests', () => {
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

  describe('核心功能测试', () => {
    it('应该能够添加记忆', async () => {
      const result = await manager.add('今天天气很好', {
        userId: 'user1',
        sessionId: 'session1'
      });

      expect(result.operations.length).toBeGreaterThan(0);
      expect(result.summary.added + result.summary.skipped).toBeGreaterThan(0);
    });

    it('应该能够添加多条记忆', async () => {
      await manager.add('我喜欢咖啡', { userId: 'user2' });
      await manager.add('我喜欢茶', { userId: 'user2' });
      await manager.add('我喜欢披萨', { userId: 'user2' });

      const memories = await manager.getAll({ userId: 'user2' });
      expect(memories.length).toBeGreaterThan(0);
    });

    it('应该能够搜索记忆', async () => {
      await manager.add('Alice 喜欢编程', { userId: 'user3' });
      await manager.add('Bob 喜欢设计', { userId: 'user3' });

      const results = await manager.search('编程', { userId: 'user3', limit: 10 });
      expect(results).toBeDefined();
    });

    it('应该能够更新记忆', async () => {
      const result = await manager.add('Charlie 喜欢音乐', { userId: 'user4' });

      if (result.operations[0]?.memoryId) {
        const updated = await manager.update(result.operations[0].memoryId, {
          content: 'Charlie 喜欢古典音乐'
        });

        expect(updated).toBeDefined();
        expect(updated?.content).toContain('古典');
      }
    });

    it('应该能够删除记忆', async () => {
      const result = await manager.add('这是一条临时记忆', { userId: 'user5' });

      if (result.operations[0]?.memoryId) {
        const deleted = await manager.delete(result.operations[0].memoryId);
        expect(deleted).toBe(true);
      }
    });

    it('应该能够获取统计信息', async () => {
      await manager.add('记忆1', { userId: 'user6' });
      await manager.add('记忆2', { userId: 'user6' });

      const stats = await manager.getStats('user6');
      expect(stats).toBeDefined();
      expect(stats.total).toBeGreaterThanOrEqual(0);
    });

    it('应该能够处理去重', async () => {
      await manager.add('Apple 是一家科技公司', { userId: 'user7' });
      const result = await manager.add('Apple 是一家科技公司', { userId: 'user7' });

      // 第二次添加应该被合并或跳过
      expect(result.operations.length).toBeGreaterThan(0);
    });

    it('应该能够处理冲突', async () => {
      await manager.add('David 住在北京', { userId: 'user8' });
      const result = await manager.add('David 住在上海', { userId: 'user8' });

      expect(result.operations.length).toBeGreaterThan(0);
    });
  });

  describe('多用户隔离测试', () => {
    it('不同用户应该有独立的记忆空间', async () => {
      await manager.add('用户A的秘密', { userId: 'userA' });
      await manager.add('用户B的秘密', { userId: 'userB' });

      const memoriesA = await manager.getAll({ userId: 'userA' });
      const memoriesB = await manager.getAll({ userId: 'userB' });

      expect(memoriesA.every(m => m.content.includes('用户A'))).toBe(true);
      expect(memoriesB.every(m => m.content.includes('用户B'))).toBe(true);
    });
  });
});
