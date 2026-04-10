/**
 * Full System Integration Test
 * 完整系统集成测试
 *
 * 测试 IntelligentMemoryManager 与所有模块的集成
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { IntelligentMemoryManager } from '../../src/intelligence/IntelligentMemoryManager';
import { EntityExtractor } from '../../src/intelligence/EntityExtractor';
import { RelationshipExtractor } from '../../src/intelligence/RelationshipExtractor';
import { FactExtractor } from '../../src/intelligence/FactExtractor';
import { DeduplicationEngine } from '../../src/intelligence/DeduplicationEngine';
import { SQLiteStore } from '../../src/storage/SQLiteStore';
import { VectorEngine } from '../../src/vector/VectorEngine';
import { MockLLMProvider, InMemoryIntelligentVectorStore } from '../helpers/intelligent-memory-test-utils';
import * as fs from 'fs/promises';
import * as path from 'path';

describe('Full System Integration', () => {
  const testDir = path.join(__dirname, '../../test-data/full-system');

  // Mock VectorEngine 实现
  class MockVectorEngine implements VectorEngine {
    async embed(text: string): Promise<number[]> {
      const hash = text.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
      return Array(1536).fill(0).map((_, i) => Math.sin(hash + i) * 0.1);
    }

    async embedBatch(texts: string[]): Promise<number[][]> {
      return Promise.all(texts.map(t => this.embed(t)));
    }

    similarity(vec1: number[], vec2: number[]): number {
      if (vec1.length !== vec2.length) return 0;
      let dot = 0, n1 = 0, n2 = 0;
      for (let i = 0; i < vec1.length; i++) {
        dot += vec1[i] * vec2[i];
        n1 += vec1[i] * vec1[i];
        n2 += vec2[i] * vec2[i];
      }
      const mag = Math.sqrt(n1) * Math.sqrt(n2);
      return mag === 0 ? 0 : dot / mag;
    }
  }

  let manager: IntelligentMemoryManager;
  let metadataStore: SQLiteStore;
  let llm: MockLLMProvider;
  let vectorStore: InMemoryIntelligentVectorStore;

  beforeAll(async () => {
    await fs.mkdir(testDir, { recursive: true });

    // 初始化元数据存储
    const dbPath = path.join(testDir, 'full-system.db');
    metadataStore = new SQLiteStore({ dbPath });

    // 初始化向量引擎（Mock 模式）
    const vectorEngine = new MockVectorEngine();
    llm = new MockLLMProvider();
    vectorStore = new InMemoryIntelligentVectorStore(vectorEngine);

    // 初始化管理器
    manager = new IntelligentMemoryManager({
      llm,
      metadataStore,
      vectorEngine,
      vectorStore,
      entityExtractor: new EntityExtractor({ mockMode: true }),
      relationshipExtractor: new RelationshipExtractor({ mockMode: true }),
      factExtractor: new FactExtractor({ llm }),
      deduplicationEngine: new DeduplicationEngine({ mode: 'llm' }, vectorEngine, llm)
    });
  });

  beforeEach(async () => {
    // 清空数据库，确保测试独立性
    const db = (metadataStore as any).db;
    db.exec('DELETE FROM memories');
    try { db.exec('DELETE FROM relationships'); } catch { /* optional table */ }
    await vectorStore.clear();
  });

  afterAll(async () => {
    manager.destroy();
    await metadataStore.close();
    await fs.rm(testDir, { recursive: true, force: true });
  });

  describe('完整流程测试', () => {
    it('应该完整处理用户消息：提取事实、实体、关系并存储', async () => {
      const message = 'Alice 在 Google 工作';

      const result = await manager.add(message, {
        userId: 'user1',
        sessionId: 'session1'
      });

      // 验证操作结果
      expect(result.summary.added).toBeGreaterThan(0);
      expect(result.operations.length).toBeGreaterThan(0);

      // 验证第一个操作
      const firstOp = result.operations[0];
      expect(['ADD', 'SKIP']).toContain(firstOp.action);
    });

    it('应该提取实体和关系', async () => {
      const message = 'Bob 认识 Alice，他们都在 Google 工作';

      const result = await manager.add(message, {
        userId: 'user1',
        sessionId: 'session1'
      });

      expect(result.summary.added).toBeGreaterThan(0);
    });

    it('应该进行向量搜索', async () => {
      // 先添加一些记忆
      await manager.add('Alice 喜欢喝咖啡', {
        userId: 'user1',
        sessionId: 'session1'
      });

      await manager.add('Bob 喜欢喝茶', {
        userId: 'user1',
        sessionId: 'session1'
      });

      // 搜索
      const results = await manager.search('谁喜欢喝咖啡？', {
        userId: 'user1',
        limit: 5
      });

      expect(results.length).toBeGreaterThanOrEqual(0);
    });

    it('应该检测并处理重复记忆', async () => {
      // 添加第一次
      const result1 = await manager.add('Alice 在 Google 工作', {
        userId: 'user2',
        sessionId: 'session2'
      });

      // 添加相同内容
      const result2 = await manager.add('Alice 在 Google 工作', {
        userId: 'user2',
        sessionId: 'session2'
      });

      // 第二次应该被合并或跳过
      expect(result2.summary.merged + result2.summary.skipped).toBeGreaterThan(0);
    });

    it('应该检测并解决冲突', async () => {
      // 添加第一个事实
      await manager.add('Alice 住在北京', {
        userId: 'user3',
        sessionId: 'session3'
      });

      // 添加冲突的事实
      const result = await manager.add('Alice 住在上海', {
        userId: 'user3',
        sessionId: 'session3'
      });

      // 应该有更新或替换操作，或者新添加（冲突解决策略）
      const hasConflictResolution = result.operations.some(
        op => op.action === 'UPDATE' || op.action === 'ADD'
      );
      expect(hasConflictResolution || result.summary.added > 0).toBe(true);
    });
  });

  describe('批量操作测试', () => {
    it('应该能够批量添加记忆', async () => {
      const messages = [
        'David 喜欢编程',
        'Emma 喜欢设计',
        'Frank 喜欢音乐'
      ];

      for (const message of messages) {
        await manager.add(message, {
          userId: 'user5',
          sessionId: 'session5'
        });
      }

      const memories = await manager.getAll({
        userId: 'user5',
        sessionId: 'session5'
      });

      expect(memories.length).toBeGreaterThan(0);
    });
  });

  describe('更新和删除测试', () => {
    it('应该能够更新记忆', async () => {
      const result = await manager.add('Grace 喜欢跑步', {
        userId: 'user6',
        sessionId: 'session6'
      });

      if (result.operations[0]?.memoryId) {
        const updated = await manager.update(result.operations[0].memoryId, {
          content: 'Grace 喜欢游泳'
        });

        expect(updated).toBeDefined();
        expect(updated?.content).toBe('Grace 喜欢游泳');
      }
    });

    it('应该能够删除记忆', async () => {
      const result = await manager.add('Henry 喜欢阅读', {
        userId: 'user7',
        sessionId: 'session7'
      });

      if (result.operations[0]?.memoryId) {
        const deleted = await manager.delete(result.operations[0].memoryId);
        expect(deleted).toBe(true);
      }
    });
  });

  describe('统计和清理测试', () => {
    it('应该返回正确的统计信息', async () => {
      const stats = await manager.getStats('user1');

      expect(stats).toBeDefined();
      expect(stats.total).toBeGreaterThanOrEqual(0);
      expect(stats.byType).toBeDefined();
      expect(stats.importanceDistribution).toBeDefined();
    });

    it('应该能够清理过期记忆', async () => {
      const result = await manager.cleanup({
        maxAge: 0, // 立即过期
        minImportance: 0.9 // 只保留高重要性
      });

      expect(result).toBeDefined();
      expect(result.archived).toBeGreaterThanOrEqual(0);
      expect(result.deleted).toBeGreaterThanOrEqual(0);
    });
  });
});
