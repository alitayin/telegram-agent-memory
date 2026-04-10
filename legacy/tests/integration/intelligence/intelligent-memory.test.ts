/**
 * Integration tests for Intelligent Memory System
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { IntelligentMemoryManager } from '../../../src/intelligence/IntelligentMemoryManager';
import { FactExtractor } from '../../../src/intelligence/FactExtractor';
import { ConflictResolver } from '../../../src/intelligence/ConflictResolver';
import { DeduplicationEngine } from '../../../src/intelligence/DeduplicationEngine';
import { LifecycleManager } from '../../../src/intelligence/LifecycleManager';
import {
  createIntelligentMemoryTestDeps,
  TestMemoryStore,
} from '../../helpers/intelligent-memory-test-utils';

describe('Intelligent Memory Integration Tests', () => {
  let manager: IntelligentMemoryManager;
  let metadataStore: TestMemoryStore;

  beforeEach(() => {
    const { llm, vectorEngine, metadataStore: store, vectorStore } = createIntelligentMemoryTestDeps();
    metadataStore = store;

    manager = new IntelligentMemoryManager({
      llm,
      vectorEngine,
      metadataStore,
      vectorStore,
      factExtractor: new FactExtractor({ llm }),
      conflictResolver: new ConflictResolver({ llm, enableLLMJudgment: true }),
      deduplicationEngine: new DeduplicationEngine({ mode: 'llm' }, vectorEngine, llm),
      lifecycleManager: new LifecycleManager(),
    });
  });

  afterEach(async () => {
    manager.destroy();
    await metadataStore.clear();
  });

  describe('End-to-End Workflow', () => {
    it('should handle complete memory lifecycle', async () => {
      const userId = 'test-user-1';
      const sessionId = 'test-session-1';

      const result1 = await manager.add('我喜欢喝咖啡，尤其是拿铁', {
        userId,
        sessionId,
      });
      expect(result1.summary.added).toBeGreaterThan(0);

      const result2 = await manager.add([
        { role: 'user', content: '我在北京工作' },
        { role: 'user', content: '我是一名软件工程师' }
      ], {
        userId,
        sessionId,
      });
      expect(result2.summary.added).toBeGreaterThan(0);

      const searchResults = await manager.search('喜欢什么饮品', {
        userId,
        sessionId,
        limit: 5
      });
      expect(searchResults.length).toBeGreaterThan(0);

      const allMemories = await manager.getAll({ userId, sessionId });
      expect(allMemories.length).toBeGreaterThan(0);

      const stats = await manager.getStats(userId);
      expect(stats.total).toBeGreaterThan(0);
      expect(stats.importanceDistribution.average).toBeGreaterThan(0);
    });

    it('should use semantic search instead of metadata contains matching', async () => {
      const userId = 'test-user-semantic';
      const sessionId = 'test-session-semantic';

      await manager.add('我喜欢喝咖啡，尤其是拿铁', { userId, sessionId });

      const searchResults = await manager.search('推荐适合我的饮品', {
        userId,
        sessionId,
        limit: 5
      });

      expect(searchResults.length).toBeGreaterThan(0);
      expect(searchResults.some((result) => result.memory.content.includes('咖啡'))).toBe(true);
    });

    it('should handle duplicate detection', async () => {
      const userId = 'test-user-2';
      const sessionId = 'test-session-2';

      await manager.add('我喜欢咖啡', { userId, sessionId });
      const result = await manager.add('我喜欢咖啡', { userId, sessionId });

      expect(result.summary.merged + result.summary.skipped).toBeGreaterThan(0);

      const memories = await manager.getAll({ userId, sessionId });
      expect(memories.length).toBeLessThanOrEqual(1);
    });

    it('should handle conflict resolution', async () => {
      const userId = 'test-user-3';
      const sessionId = 'test-session-3';

      await manager.add('我在北京工作', { userId, sessionId });
      const result = await manager.add('我在上海工作', { userId, sessionId });

      expect(result.summary.updated + result.summary.added).toBeGreaterThan(0);
    });

    it('should filter by importance', async () => {
      const userId = 'test-user-4';
      const sessionId = 'test-session-4';

      await manager.add('我喜欢咖啡', { userId, sessionId });
      await manager.add('你好', { userId, sessionId });
      await manager.add('我在北京工作', { userId, sessionId });

      const results = await manager.search('北京工作', {
        userId,
        sessionId,
        minImportance: 0.5
      });

      expect(results.every((r) => (r.memory.metadata.importance ?? 0) >= 0.5)).toBe(true);
    });

    it('should handle memory updates', async () => {
      const userId = 'test-user-5';
      const sessionId = 'test-session-5';

      const addResult = await manager.add('我喜欢咖啡', { userId, sessionId });
      const memoryId = addResult.operations[0].memoryId!;

      const updated = await manager.update(memoryId, {
        content: '我非常喜欢咖啡和茶'
      });

      expect(updated).not.toBeNull();
      expect(updated?.content).toContain('茶');

      const memory = await manager.get(memoryId);
      expect(memory?.content).toContain('茶');
    });

    it('should build prompt context from semantic search results', async () => {
      const userId = 'test-user-context';
      const sessionId = 'test-session-context';

      await manager.add('我喜欢跑步和徒步', { userId, sessionId });
      await manager.add('我周末常去爬山', { userId, sessionId });

      const context = await manager.buildContext('适合我的运动建议', {
        userId,
        sessionId,
        limit: 3,
      });

      expect(context.memories.length).toBeGreaterThan(0);
      expect(context.text).toContain('Relevant long-term memory');
    });

    it('should handle memory deletion', async () => {
      const userId = 'test-user-6';
      const sessionId = 'test-session-6';

      const addResult = await manager.add('我喜欢咖啡', { userId, sessionId });
      const memoryId = addResult.operations[0].memoryId!;

      const deleted = await manager.delete(memoryId);
      expect(deleted).toBe(true);

      const memory = await manager.get(memoryId);
      expect(memory).toBeNull();
    });
  });
});
