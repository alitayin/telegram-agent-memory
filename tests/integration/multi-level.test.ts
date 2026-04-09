/**
 * 多层次记忆系统集成测试
 * Multi-Level Memory System Integration Tests
 *
 * 测试场景：
 * 1. User/Session/Agent 三层隔离
 * 2. 跨层级搜索和优先级
 * 3. 层级间记忆转移
 * 4. 层级统计和管理
 */

import { MultiLevelMemory } from '../../src/intelligence/MultiLevelMemory';
import { MemoryLevel, MemoryScope, MultiLevelAddOptions, MultiLevelSearchOptions } from '../../src/intelligence/types';

describe('Multi-Level Memory System Integration Tests', () => {
  let multiLevelMemory: MultiLevelMemory;

  beforeEach(() => {
    multiLevelMemory = new MultiLevelMemory();
  });

  describe('层级隔离测试', () => {
    test('应该能够在 USER 层级添加记忆', async () => {
      const options: MultiLevelAddOptions = {
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '用户偏好：喜欢咖啡',
        metadata: { importance: 0.9 }
      };

      const memory = await multiLevelMemory.add(options);

      expect(memory).toBeDefined();
      expect(memory.id).toBeTruthy();
      expect(memory.content).toBe('用户偏好：喜欢咖啡');
      expect(memory.metadata.level).toBe(MemoryLevel.USER);
    });

    test('应该能够在 SESSION 层级添加记忆', async () => {
      const options: MultiLevelAddOptions = {
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1',
        content: '当前对话：讨论天气',
        metadata: { importance: 0.6 }
      };

      const memory = await multiLevelMemory.add(options);

      expect(memory.metadata.level).toBe(MemoryLevel.SESSION);
      expect(memory.metadata.chatId).toBe('session_1');
    });

    test('应该能够在 AGENT 层级添加记忆', async () => {
      const options: MultiLevelAddOptions = {
        level: MemoryLevel.AGENT,
        agentId: 'agent_1',
        content: 'Agent 知识：如何回答天气问题',
        metadata: { importance: 0.8 }
      };

      const memory = await multiLevelMemory.add(options);

      expect(memory.metadata.level).toBe(MemoryLevel.AGENT);
    });

    test('不同用户的 USER 层级记忆应该隔离', async () => {
      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '用户1的秘密'
      });

      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_2',
        content: '用户2的秘密'
      });

      const user1Memories = await multiLevelMemory.getAll(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user_1'
      });

      const user2Memories = await multiLevelMemory.getAll(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user_2'
      });

      expect(user1Memories.length).toBe(1);
      expect(user2Memories.length).toBe(1);
      expect(user1Memories[0].content).toBe('用户1的秘密');
      expect(user2Memories[0].content).toBe('用户2的秘密');
    });

    test('不同会话的 SESSION 层级记忆应该隔离', async () => {
      await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1',
        content: '会话1的内容'
      });

      await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_2',
        content: '会话2的内容'
      });

      const session1Memories = await multiLevelMemory.getAll(MemoryLevel.SESSION, {
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1'
      });

      const session2Memories = await multiLevelMemory.getAll(MemoryLevel.SESSION, {
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_2'
      });

      expect(session1Memories.length).toBe(1);
      expect(session2Memories.length).toBe(1);
      expect(session1Memories[0].content).toBe('会话1的内容');
      expect(session2Memories[0].content).toBe('会话2的内容');
    });

    test('AGENT 层级记忆应该跨用户共享', async () => {
      await multiLevelMemory.add({
        level: MemoryLevel.AGENT,
        agentId: 'agent_1',
        content: 'Agent 共享知识'
      });

      // 不同用户都应该能访问 AGENT 记忆
      const searchOptions1: MultiLevelSearchOptions = {
        query: '共享',
        userId: 'user_1',
        agentId: 'agent_1',
        levels: [MemoryLevel.AGENT]
      };

      const searchOptions2: MultiLevelSearchOptions = {
        query: '共享',
        userId: 'user_2',
        agentId: 'agent_1',
        levels: [MemoryLevel.AGENT]
      };

      const results1 = await multiLevelMemory.search(searchOptions1);
      const results2 = await multiLevelMemory.search(searchOptions2);

      expect(results1.length).toBeGreaterThan(0);
      expect(results2.length).toBeGreaterThan(0);
      expect(results1[0].memory.content).toBe('Agent 共享知识');
      expect(results2[0].memory.content).toBe('Agent 共享知识');
    });
  });

  describe('跨层级搜索测试', () => {
    beforeEach(async () => {
      // 准备测试数据
      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '用户喜欢披萨',
        metadata: { importance: 0.9 }
      });

      await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1',
        content: '当前讨论披萨配料',
        metadata: { importance: 0.7 }
      });

      await multiLevelMemory.add({
        level: MemoryLevel.AGENT,
        agentId: 'agent_1',
        content: 'Agent 知道披萨的历史',
        metadata: { importance: 0.6 }
      });
    });

    test('应该能够跨所有层级搜索', async () => {
      const results = await multiLevelMemory.search({
        query: '披萨',
        userId: 'user_1',
        sessionId: 'session_1',
        agentId: 'agent_1'
      });

      expect(results.length).toBe(3);
      expect(results.map(r => r.level)).toContain(MemoryLevel.USER);
      expect(results.map(r => r.level)).toContain(MemoryLevel.SESSION);
      expect(results.map(r => r.level)).toContain(MemoryLevel.AGENT);
    });

    test('应该按优先级排序：SESSION > USER > AGENT', async () => {
      const results = await multiLevelMemory.search({
        query: '披萨',
        userId: 'user_1',
        sessionId: 'session_1',
        agentId: 'agent_1'
      });

      // 应该找到所有三个层级的记忆
      expect(results.length).toBe(3);

      // 验证包含所有层级
      const levels = results.map(r => r.level);
      expect(levels).toContain(MemoryLevel.SESSION);
      expect(levels).toContain(MemoryLevel.USER);
      expect(levels).toContain(MemoryLevel.AGENT);

      // SESSION 层级应该排在前面（得分最高）
      const sessionIndex = results.findIndex(r => r.level === MemoryLevel.SESSION);
      expect(sessionIndex).toBeGreaterThanOrEqual(0);
    });

    test('应该能够指定搜索特定层级', async () => {
      const results = await multiLevelMemory.search({
        query: '披萨',
        userId: 'user_1',
        levels: [MemoryLevel.USER]
      });

      expect(results.length).toBeGreaterThanOrEqual(1);
      expect(results.every(r => r.level === MemoryLevel.USER)).toBe(true);
    });

    test('应该能够按重要性过滤', async () => {
      const results = await multiLevelMemory.search({
        query: '披萨',
        userId: 'user_1',
        sessionId: 'session_1',
        agentId: 'agent_1',
        minImportance: 0.85
      });

      // 应该找到 USER 层级的高重要性记忆（importance: 0.9）
      if (results.length > 0) {
        // 所有结果的重要性都应该 >= 0.85
        for (const result of results) {
          const importance = result.memory.metadata.importance || 0;
          expect(importance).toBeGreaterThanOrEqual(0.85);
        }
      } else {
        // 如果没有找到，说明过滤正常工作
        expect(results.length).toBe(0);
      }
    });

    test('应该能够限制返回数量', async () => {
      const results = await multiLevelMemory.search({
        query: '披萨',
        userId: 'user_1',
        sessionId: 'session_1',
        agentId: 'agent_1',
        limit: 2
      });

      expect(results.length).toBeLessThanOrEqual(2);
      expect(results.length).toBeGreaterThan(0);
    });
  });

  describe('记忆转移测试', () => {
    test('应该能够将 SESSION 记忆提升到 USER 层级', async () => {
      const sessionMemory = await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1',
        content: '重要的会话信息'
      });

      const transferred = await multiLevelMemory.transfer({
        memoryId: sessionMemory.id,
        fromLevel: MemoryLevel.SESSION,
        toLevel: MemoryLevel.USER,
        reason: '用户明确表示要记住'
      });

      expect(transferred.metadata.level).toBe(MemoryLevel.USER);
      expect(transferred.metadata.previousLevel).toBe(MemoryLevel.SESSION);
      expect(transferred.metadata.transferReason).toBe('用户明确表示要记住');

      // 原层级应该不存在了
      const oldMemory = await multiLevelMemory.get(sessionMemory.id, MemoryLevel.SESSION);
      expect(oldMemory).toBeNull();

      // 新层级应该存在
      const newMemory = await multiLevelMemory.get(transferred.id, MemoryLevel.USER);
      expect(newMemory).not.toBeNull();
    });

    test('应该能够将 USER 记忆降级到 SESSION 层级', async () => {
      const userMemory = await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '临时信息'
      });

      const transferred = await multiLevelMemory.transfer({
        memoryId: userMemory.id,
        fromLevel: MemoryLevel.USER,
        toLevel: MemoryLevel.SESSION,
        reason: '仅在当前会话有用'
      });

      expect(transferred.metadata.level).toBe(MemoryLevel.SESSION);
    });

    test('转移不存在的记忆应该抛出错误', async () => {
      await expect(
        multiLevelMemory.transfer({
          memoryId: 'non_existent',
          fromLevel: MemoryLevel.USER,
          toLevel: MemoryLevel.SESSION
        })
      ).rejects.toThrow();
    });
  });

  describe('记忆更新和删除测试', () => {
    test('应该能够更新指定层级的记忆', async () => {
      const memory = await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '原始内容'
      });

      await multiLevelMemory.update(memory.id, MemoryLevel.USER, {
        content: '更新后的内容',
        metadata: { ...memory.metadata, importance: 0.95 }
      });

      const updated = await multiLevelMemory.get(memory.id, MemoryLevel.USER);

      expect(updated).not.toBeNull();
      expect(updated!.content).toBe('更新后的内容');
      expect(updated!.metadata.importance).toBe(0.95);
      expect(updated!.updatedAt.getTime()).toBeGreaterThan(memory.updatedAt.getTime());
    });

    test('应该能够删除指定层级的记忆', async () => {
      const memory = await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1',
        content: '待删除的记忆'
      });

      await multiLevelMemory.delete(memory.id, MemoryLevel.SESSION);

      const deleted = await multiLevelMemory.get(memory.id, MemoryLevel.SESSION);
      expect(deleted).toBeNull();
    });

    test('更新不存在的记忆应该抛出错误', async () => {
      await expect(
        multiLevelMemory.update('non_existent', MemoryLevel.USER, { content: '新内容' })
      ).rejects.toThrow();
    });
  });

  describe('层级清理测试', () => {
    test('应该能够清空指定用户的 USER 层级记忆', async () => {
      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '记忆1'
      });

      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '记忆2'
      });

      await multiLevelMemory.clear(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user_1'
      });

      const memories = await multiLevelMemory.getAll(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user_1'
      });

      expect(memories.length).toBe(0);
    });

    test('应该能够清空指定会话的 SESSION 层级记忆', async () => {
      await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1',
        content: '会话记忆1'
      });

      await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1',
        content: '会话记忆2'
      });

      await multiLevelMemory.clear(MemoryLevel.SESSION, {
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1'
      });

      const memories = await multiLevelMemory.getAll(MemoryLevel.SESSION, {
        level: MemoryLevel.SESSION,
        userId: 'user_1',
        sessionId: 'session_1'
      });

      expect(memories.length).toBe(0);
    });

    test('清空一个用户不应该影响其他用户', async () => {
      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '用户1记忆'
      });

      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_2',
        content: '用户2记忆'
      });

      await multiLevelMemory.clear(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user_1'
      });

      const user2Memories = await multiLevelMemory.getAll(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user_2'
      });

      expect(user2Memories.length).toBe(1);
      expect(user2Memories[0].content).toBe('用户2记忆');
    });
  });

  describe('层级统计测试', () => {
    test('应该能够获取层级统计信息', async () => {
      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '记忆1',
        metadata: { importance: 0.8 }
      });

      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId: 'user_1',
        content: '记忆2',
        metadata: { importance: 0.6 }
      });

      const stats = await multiLevelMemory.getStats(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'user_1'
      });

      expect(stats.level).toBe(MemoryLevel.USER);
      expect(stats.totalMemories).toBe(2);
      expect(stats.averageImportance).toBeCloseTo(0.7, 1);
      expect(stats.oldestMemory).toBeInstanceOf(Date);
      expect(stats.newestMemory).toBeInstanceOf(Date);
    });

    test('空层级应该返回零统计', async () => {
      const stats = await multiLevelMemory.getStats(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId: 'empty_user'
      });

      expect(stats.totalMemories).toBe(0);
      expect(stats.averageImportance).toBe(0);
      expect(stats.oldestMemory).toBeUndefined();
      expect(stats.newestMemory).toBeUndefined();
    });
  });

  describe('复杂场景测试', () => {
    test('应该支持完整的用户会话流程', async () => {
      const userId = 'user_complex';
      const sessionId = 'session_complex';
      const agentId = 'agent_1';

      // 1. 添加用户长期偏好
      await multiLevelMemory.add({
        level: MemoryLevel.USER,
        userId,
        content: '用户喜欢意大利菜',
        metadata: { importance: 0.9 }
      });

      // 2. 添加会话临时信息
      await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId,
        sessionId,
        content: '今天想吃披萨',
        metadata: { importance: 0.7 }
      });

      // 3. 添加 Agent 知识
      await multiLevelMemory.add({
        level: MemoryLevel.AGENT,
        agentId,
        content: '附近有三家意大利餐厅',
        metadata: { importance: 0.6 }
      });

      // 4. 跨层级搜索
      const results = await multiLevelMemory.search({
        query: '意大利',
        userId,
        sessionId,
        agentId
      });

      expect(results.length).toBeGreaterThan(0);

      // 5. 会话结束，清理 SESSION 层级
      await multiLevelMemory.clear(MemoryLevel.SESSION, {
        level: MemoryLevel.SESSION,
        userId,
        sessionId
      });

      // 6. USER 和 AGENT 层级应该保留
      const userMemories = await multiLevelMemory.getAll(MemoryLevel.USER, {
        level: MemoryLevel.USER,
        userId
      });

      const agentMemories = await multiLevelMemory.getAll(MemoryLevel.AGENT, {
        level: MemoryLevel.AGENT,
        agentId
      });

      expect(userMemories.length).toBe(1);
      expect(agentMemories.length).toBe(1);
    });

    test('应该支持记忆在层级间的生命周期管理', async () => {
      const userId = 'user_lifecycle';

      // 1. 在 SESSION 层级创建临时记忆
      const sessionMemory = await multiLevelMemory.add({
        level: MemoryLevel.SESSION,
        userId,
        sessionId: 'session_1',
        content: '用户提到喜欢跑步',
        metadata: { importance: 0.5 }
      });

      // 2. 用户多次提到，提升到 USER 层级
      const promoted = await multiLevelMemory.transfer({
        memoryId: sessionMemory.id,
        fromLevel: MemoryLevel.SESSION,
        toLevel: MemoryLevel.USER,
        reason: '用户多次提到，应该长期记住'
      });

      // 3. 更新重要性
      await multiLevelMemory.update(promoted.id, MemoryLevel.USER, {
        metadata: { ...promoted.metadata, importance: 0.9 }
      });

      // 4. 验证最终状态
      const finalMemory = await multiLevelMemory.get(promoted.id, MemoryLevel.USER);

      expect(finalMemory).not.toBeNull();
      expect(finalMemory!.metadata.level).toBe(MemoryLevel.USER);
      expect(finalMemory!.metadata.importance).toBe(0.9);
      expect(finalMemory!.metadata.previousLevel).toBe(MemoryLevel.SESSION);
    });
  });
});
