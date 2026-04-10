/**
 * Multi-Level Memory System Tests
 */

import { MultiLevelMemory } from '../../src/intelligence/MultiLevelMemory';
import { MemoryLevel } from '../../src/intelligence/types';

describe('MultiLevelMemory', () => {
  let memory: MultiLevelMemory;

  beforeEach(() => {
    memory = new MultiLevelMemory();
  });

  describe('Basic Operations', () => {
    it('should add memory to USER level', async () => {
      const result = await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '喜欢咖啡'
      });

      expect(result).toBeDefined();
      expect(result.content).toBe('喜欢咖啡');
      expect(result.metadata.level).toBe(MemoryLevel.USER);
      expect(result.metadata.userId).toBe('user123');
    });

    it('should add memory to SESSION level', async () => {
      const result = await memory.add({
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session456',
        content: '今天讨论了项目计划'
      });

      expect(result).toBeDefined();
      expect(result.content).toBe('今天讨论了项目计划');
      expect(result.metadata.level).toBe(MemoryLevel.SESSION);
      expect(result.metadata.chatId).toBe('session456');
    });

    it('should add memory to AGENT level', async () => {
      const result = await memory.add({
        level: MemoryLevel.AGENT,
        agentId: 'bot001',
        content: 'TypeScript 是一种类型安全的语言'
      });

      expect(result).toBeDefined();
      expect(result.content).toBe('TypeScript 是一种类型安全的语言');
      expect(result.metadata.level).toBe(MemoryLevel.AGENT);
    });

    it('should retrieve memory by ID', async () => {
      const added = await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '喜欢披萨'
      });

      const retrieved = await memory.get(added.id, MemoryLevel.USER);

      expect(retrieved).toBeDefined();
      expect(retrieved?.id).toBe(added.id);
      expect(retrieved?.content).toBe('喜欢披萨');
    });

    it('should return null for non-existent memory', async () => {
      const result = await memory.get('non-existent', MemoryLevel.USER);
      expect(result).toBeNull();
    });

    it('should delete memory', async () => {
      const added = await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '测试删除'
      });

      await memory.delete(added.id, MemoryLevel.USER);

      const retrieved = await memory.get(added.id, MemoryLevel.USER);
      expect(retrieved).toBeNull();
    });
  });

  describe('Multi-Level Search', () => {
    beforeEach(async () => {
      // Add memories to different levels
      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '喜欢咖啡'
      });

      await memory.add({
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session456',
        content: '今天喝了咖啡'
      });

      await memory.add({
        level: MemoryLevel.AGENT,
        agentId: 'bot001',
        content: '咖啡含有咖啡因'
      });
    });

    it('should search across all levels', async () => {
      const results = await memory.search({
        query: '咖啡',
        userId: 'user123',
        sessionId: 'session456'
      });

      expect(results.length).toBeGreaterThan(0);

      // Should find memories from multiple levels
      const levels = new Set(results.map(r => r.level));
      expect(levels.size).toBeGreaterThan(1);
    });

    it('should search specific levels only', async () => {
      const results = await memory.search({
        query: '咖啡',
        userId: 'user123',
        levels: [MemoryLevel.USER, MemoryLevel.SESSION]
      });

      expect(results.length).toBeGreaterThan(0);

      // Should not include AGENT level
      const hasAgentLevel = results.some(r => r.level === MemoryLevel.AGENT);
      expect(hasAgentLevel).toBe(false);
    });

    it('should prioritize SESSION level over others', async () => {
      const results = await memory.search({
        query: '咖啡',
        userId: 'user123',
        sessionId: 'session456'
      });

      expect(results.length).toBeGreaterThan(0);

      // SESSION level should have higher scores
      const sessionResults = results.filter(r => r.level === MemoryLevel.SESSION);
      const otherResults = results.filter(r => r.level !== MemoryLevel.SESSION);

      if (sessionResults.length > 0 && otherResults.length > 0) {
        expect(sessionResults[0].score).toBeGreaterThanOrEqual(otherResults[0].score);
      }
    });

    it('should filter by minimum importance', async () => {
      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '重要信息',
        metadata: { importance: 0.9 }
      });

      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '不重要信息',
        metadata: { importance: 0.2 }
      });

      const results = await memory.search({
        query: '信息',
        userId: 'user123',
        minImportance: 0.5
      });

      expect(results.length).toBeGreaterThan(0);
      results.forEach(r => {
        expect(r.memory.metadata.importance || 0).toBeGreaterThanOrEqual(0.5);
      });
    });

    it('should limit search results', async () => {
      // Add multiple memories
      for (let i = 0; i < 5; i++) {
        await memory.add({
          level: MemoryLevel.USER,
          userId: 'user123',
          content: `测试记忆 ${i}`
        });
      }

      const results = await memory.search({
        query: '测试',
        userId: 'user123',
        limit: 3
      });

      expect(results.length).toBeLessThanOrEqual(3);
    });

    it('should isolate memories by userId', async () => {
      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: 'User 123 的记忆'
      });

      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user456',
        content: 'User 456 的记忆'
      });

      const results = await memory.search({
        query: '记忆',
        userId: 'user123',
        levels: [MemoryLevel.USER]
      });

      expect(results.length).toBeGreaterThan(0);
      results.forEach(r => {
        expect(r.memory.metadata.userId).toBe('user123');
      });
    });
  });

  describe('Memory Transfer', () => {
    it('should promote memory from SESSION to USER level', async () => {
      const sessionMemory = await memory.add({
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session456',
        content: '重要的会话信息'
      });

      const transferred = await memory.transfer({
        memoryId: sessionMemory.id,
        fromLevel: MemoryLevel.SESSION,
        toLevel: MemoryLevel.USER,
        reason: '用户明确表示要记住'
      });

      expect(transferred.metadata.level).toBe(MemoryLevel.USER);
      expect(transferred.metadata.previousLevel).toBe(MemoryLevel.SESSION);
      expect(transferred.metadata.transferReason).toBe('用户明确表示要记住');

      // Original should be deleted
      const original = await memory.get(sessionMemory.id, MemoryLevel.SESSION);
      expect(original).toBeNull();

      // Should exist in USER level
      const inUserLevel = await memory.get(transferred.id, MemoryLevel.USER);
      expect(inUserLevel).toBeDefined();
    });

    it('should demote memory from USER to SESSION level', async () => {
      const userMemory = await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '临时信息'
      });

      const transferred = await memory.transfer({
        memoryId: userMemory.id,
        fromLevel: MemoryLevel.USER,
        toLevel: MemoryLevel.SESSION,
        reason: '不再需要长期保存'
      });

      expect(transferred.metadata.level).toBe(MemoryLevel.SESSION);
      expect(transferred.metadata.previousLevel).toBe(MemoryLevel.USER);
    });

    it('should throw error when transferring non-existent memory', async () => {
      await expect(
        memory.transfer({
          memoryId: 'non-existent',
          fromLevel: MemoryLevel.SESSION,
          toLevel: MemoryLevel.USER
        })
      ).rejects.toThrow();
    });
  });

  describe('Level Management', () => {
    it('should get all memories from a level', async () => {
      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '记忆1'
      });

      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '记忆2'
      });

      const all = await memory.getAll(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user123'
      });

      expect(all.length).toBe(2);
    });

    it('should clear all memories from a level', async () => {
      await memory.add({
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session456',
        content: '会话记忆1'
      });

      await memory.add({
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session456',
        content: '会话记忆2'
      });

      await memory.clear(MemoryLevel.SESSION, {
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session456'
      });

      const all = await memory.getAll(MemoryLevel.SESSION, {
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session456'
      });

      expect(all.length).toBe(0);
    });

    it('should get statistics for a level', async () => {
      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '记忆1',
        metadata: { importance: 0.8 }
      });

      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '记忆2',
        metadata: { importance: 0.6 }
      });

      const stats = await memory.getStats(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user123'
      });

      expect(stats.level).toBe(MemoryLevel.USER);
      expect(stats.totalMemories).toBe(2);
      expect(stats.averageImportance).toBeCloseTo(0.7, 1);
      expect(stats.oldestMemory).toBeDefined();
      expect(stats.newestMemory).toBeDefined();
    });

    it('should return empty stats for empty level', async () => {
      const stats = await memory.getStats(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'empty-user'
      });

      expect(stats.totalMemories).toBe(0);
      expect(stats.averageImportance).toBe(0);
    });
  });

  describe('Update Operations', () => {
    it('should update memory content', async () => {
      const added = await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '原始内容'
      });

      await memory.update(added.id, MemoryLevel.USER, {
        content: '更新后的内容'
      });

      const updated = await memory.get(added.id, MemoryLevel.USER);
      expect(updated?.content).toBe('更新后的内容');
      expect(updated?.updatedAt.getTime()).toBeGreaterThan(added.updatedAt.getTime());
    });

    it('should update memory metadata', async () => {
      const added = await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '测试内容',
        metadata: { importance: 0.5 }
      });

      await memory.update(added.id, MemoryLevel.USER, {
        metadata: {
          ...added.metadata,
          importance: 0.9,
          tags: ['重要']
        }
      });

      const updated = await memory.get(added.id, MemoryLevel.USER);
      expect(updated?.metadata.importance).toBe(0.9);
      expect(updated?.metadata.tags).toContain('重要');
    });

    it('should throw error when updating non-existent memory', async () => {
      await expect(
        memory.update('non-existent', MemoryLevel.USER, {
          content: '新内容'
        })
      ).rejects.toThrow();
    });
  });

  describe('Scope Isolation', () => {
    it('should isolate SESSION memories by sessionId', async () => {
      await memory.add({
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session1',
        content: 'Session 1 记忆'
      });

      await memory.add({
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session2',
        content: 'Session 2 记忆'
      });

      const session1Memories = await memory.getAll(MemoryLevel.SESSION, {
        level: MemoryLevel.SESSION,
        userId: 'user123',
        sessionId: 'session1'
      });

      expect(session1Memories.length).toBe(1);
      expect(session1Memories[0].content).toBe('Session 1 记忆');
    });

    it('should share AGENT memories across users', async () => {
      await memory.add({
        level: MemoryLevel.AGENT,
        agentId: 'bot001',
        content: '通用知识'
      });

      // Search from different users
      const user1Results = await memory.search({
        query: '通用',
        userId: 'user1',
        levels: [MemoryLevel.AGENT]
      });

      const user2Results = await memory.search({
        query: '通用',
        userId: 'user2',
        levels: [MemoryLevel.AGENT]
      });

      expect(user1Results.length).toBeGreaterThan(0);
      expect(user2Results.length).toBeGreaterThan(0);
      expect(user1Results[0].memory.id).toBe(user2Results[0].memory.id);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty search query', async () => {
      await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: '测试内容'
      });

      const results = await memory.search({
        query: '',
        userId: 'user123'
      });

      // Empty query should still return results (all memories)
      expect(results).toBeDefined();
    });

    it('should handle special characters in content', async () => {
      const specialContent = '特殊字符: @#$%^&*()_+-=[]{}|;:\'",.<>?/\\';

      const added = await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: specialContent
      });

      const retrieved = await memory.get(added.id, MemoryLevel.USER);
      expect(retrieved?.content).toBe(specialContent);
    });

    it('should handle very long content', async () => {
      const longContent = 'A'.repeat(10000);

      const added = await memory.add({
        level: MemoryLevel.USER,
        userId: 'user123',
        content: longContent
      });

      const retrieved = await memory.get(added.id, MemoryLevel.USER);
      expect(retrieved?.content).toBe(longContent);
    });

    it('should handle concurrent operations', async () => {
      const promises = [];

      for (let i = 0; i < 10; i++) {
        promises.push(
          memory.add({
            level: MemoryLevel.USER,
            userId: 'user123',
            content: `并发记忆 ${i}`
          })
        );
      }

      const results = await Promise.all(promises);
      expect(results.length).toBe(10);

      // All should have unique IDs
      const ids = new Set(results.map(r => r.id));
      expect(ids.size).toBe(10);
    });
  });
});
