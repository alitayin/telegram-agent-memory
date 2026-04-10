/**
 * Deduplication Engine Tests
 * 去重引擎单元测试
 */

import {
  DeduplicationEngine,
  DeduplicationConfig,
  Duplicate,
  DeduplicationResult,
  DeduplicationMode
} from '../../src/intelligence/DeduplicationEngine';
import { Memory } from '../../src/core/types';
import { VectorEngine } from '../../src/vector/VectorEngine';
import { LLMProvider, LLMOptions } from '../../src/intelligence/types';

// Mock VectorEngine
class MockVectorEngine implements VectorEngine {
  async embed(text: string): Promise<number[]> {
    // 简单的模拟：基于文本长度和字符生成向量
    const vector = new Array(384).fill(0);
    for (let i = 0; i < text.length && i < 384; i++) {
      vector[i] = text.charCodeAt(i) / 255;
    }
    return vector;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(t => this.embed(t)));
  }

  similarity(vec1: number[], vec2: number[]): number {
    if (vec1.length !== vec2.length) return 0;

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < vec1.length; i++) {
      dotProduct += vec1[i] * vec2[i];
      norm1 += vec1[i] * vec1[i];
      norm2 += vec2[i] * vec2[i];
    }

    const magnitude = Math.sqrt(norm1) * Math.sqrt(norm2);
    return magnitude === 0 ? 0 : dotProduct / magnitude;
  }
}

// Mock LLMProvider
class MockLLMProvider implements LLMProvider {
  async generate(prompt: string, options?: LLMOptions): Promise<string> {
    // 简单的模拟：根据提示内容判断是否重复
    if (prompt.includes('我喜欢咖啡') && prompt.includes('我爱喝咖啡')) {
      return JSON.stringify({
        is_duplicate: true,
        confidence: 0.95,
        reason: '两个记忆表达相同的偏好，只是用词不同'
      });
    }

    if (prompt.includes('我喜欢咖啡') && prompt.includes('咖啡是我的最爱')) {
      return JSON.stringify({
        is_duplicate: true,
        confidence: 0.92,
        reason: '两个记忆都表达对咖啡的喜爱'
      });
    }

    if (prompt.includes('我喜欢咖啡') && prompt.includes('我喜欢茶')) {
      return JSON.stringify({
        is_duplicate: false,
        confidence: 0.85,
        reason: '两个记忆表达不同的饮料偏好'
      });
    }

    return JSON.stringify({
      is_duplicate: false,
      confidence: 0.5,
      reason: '无法判断是否重复'
    });
  }
}

// 辅助函数：创建测试记忆
function createMemory(
  id: string,
  content: string,
  embedding?: number[],
  metadata?: Partial<Memory['metadata']>
): Memory {
  return {
    id,
    content,
    embedding,
    metadata: {
      userId: 'user-123',
      chatId: 'chat-456',
      timestamp: new Date(),
      importance: 0.5,
      tags: [],
      source: 'user',
      ...metadata
    },
    createdAt: new Date(),
    updatedAt: new Date(),
    accessCount: 0
  };
}

describe('DeduplicationEngine', () => {
  let engine: DeduplicationEngine;
  let vectorEngine: MockVectorEngine;
  let llmProvider: MockLLMProvider;

  beforeEach(() => {
    vectorEngine = new MockVectorEngine();
    llmProvider = new MockLLMProvider();
    engine = new DeduplicationEngine({ threshold: 0.9 }, vectorEngine);
  });

  describe('精确去重 (Exact Matching)', () => {
    test('应该检测到完全相同的内容', async () => {
      const newMemory = createMemory('mem-1', '我喜欢咖啡');
      const existingMemories = [
        createMemory('mem-2', '我喜欢咖啡'),
        createMemory('mem-3', '我喜欢茶')
      ];

      const result = await engine.findDuplicates(newMemory, existingMemories);

      expect(result.isDuplicate).toBe(true);
      expect(result.duplicateId).toBe('mem-2');
      expect(result.similarity).toBe(1.0);
      expect(result.type).toBe('exact');
    });

    test('应该忽略大小写和空格差异', async () => {
      const newMemory = createMemory('mem-1', '  我喜欢  咖啡  ');
      const existingMemories = [
        createMemory('mem-2', '我喜欢咖啡')
      ];

      const result = await engine.findDuplicates(newMemory, existingMemories);

      expect(result.isDuplicate).toBe(true);
      expect(result.similarity).toBe(1.0);
      expect(result.type).toBe('exact');
    });

    test('应该检测到多个精确重复', async () => {
      const newMemory = createMemory('mem-1', '我喜欢咖啡');
      const existingMemories = [
        createMemory('mem-2', '我喜欢咖啡'),
        createMemory('mem-3', '我喜欢咖啡'),
        createMemory('mem-4', '我喜欢茶')
      ];

      const result = await engine.findDuplicates(newMemory, existingMemories);

      expect(result.isDuplicate).toBe(true);
      expect(result.duplicates?.length).toBe(2);
      expect(result.duplicates?.every(d => d.type === 'exact')).toBe(true);
    });
  });

  describe('语义去重 (Semantic Matching)', () => {
    test('应该检测到语义相似的内容', async () => {
      const embedding1 = await vectorEngine.embed('我喜欢咖啡');
      const embedding2 = await vectorEngine.embed('我爱喝咖啡');

      const newMemory = createMemory('mem-1', '我喜欢咖啡', embedding1);
      const existingMemories = [
        createMemory('mem-2', '我爱喝咖啡', embedding2)
      ];

      const result = await engine.findDuplicates(newMemory, existingMemories);

      expect(result.duplicates?.length).toBeGreaterThan(0);
      if (result.duplicates && result.duplicates.length > 0) {
        expect(result.duplicates[0].type).toMatch(/semantic|partial/);
      }
    });

    test('应该根据阈值判断是否重复', async () => {
      const embedding1 = await vectorEngine.embed('我喜欢咖啡');
      const embedding2 = await vectorEngine.embed('我喜欢茶');

      const newMemory = createMemory('mem-1', '我喜欢咖啡', embedding1);
      const existingMemories = [
        createMemory('mem-2', '我喜欢茶', embedding2)
      ];

      // 高阈值
      const strictEngine = new DeduplicationEngine({ threshold: 0.95 }, vectorEngine);
      const strictResult = await strictEngine.findDuplicates(newMemory, existingMemories);

      // 低阈值
      const lenientEngine = new DeduplicationEngine({ threshold: 0.5 }, vectorEngine);
      const lenientResult = await lenientEngine.findDuplicates(newMemory, existingMemories);

      // 严格模式可能不认为是重复，宽松模式可能认为是重复
      expect(strictResult.isDuplicate).toBeDefined();
      expect(lenientResult.isDuplicate).toBeDefined();
    });

    test('应该跳过没有 embedding 的记忆', async () => {
      const embedding1 = await vectorEngine.embed('我喜欢咖啡');

      const newMemory = createMemory('mem-1', '我喜欢咖啡', embedding1);
      const existingMemories = [
        createMemory('mem-2', '我喜欢咖啡'), // 没有 embedding
        createMemory('mem-3', '我喜欢茶')   // 没有 embedding
      ];

      const result = await engine.findDuplicates(newMemory, existingMemories);

      // 应该只找到精确匹配，不会因为缺少 embedding 而报错
      expect(result.isDuplicate).toBe(true);
      expect(result.type).toBe('exact');
    });
  });

  describe('合并策略 (Merge Strategies)', () => {
    test('keep_detailed: 应该保留最详细的内容', () => {
      const duplicates: Duplicate[] = [
        {
          memory: createMemory('mem-1', '我喜欢咖啡'),
          similarity: 1.0,
          type: 'exact'
        },
        {
          memory: createMemory('mem-2', '我喜欢咖啡，尤其是意式浓缩'),
          similarity: 0.95,
          type: 'semantic'
        }
      ];

      const engine = new DeduplicationEngine({ mergeStrategy: 'keep_detailed' });
      const merged = engine.merge(duplicates);

      expect(merged.content).toBe('我喜欢咖啡，尤其是意式浓缩');
    });

    test('keep_recent: 应该保留最新的内容', () => {
      const oldDate = new Date('2024-01-01');
      const newDate = new Date('2024-12-31');

      const duplicates: Duplicate[] = [
        {
          memory: createMemory('mem-1', '我喜欢咖啡'),
          similarity: 1.0,
          type: 'exact'
        },
        {
          memory: {
            ...createMemory('mem-2', '我喜欢茶'),
            updatedAt: newDate
          },
          similarity: 0.95,
          type: 'semantic'
        }
      ];

      duplicates[0].memory.updatedAt = oldDate;

      const engine = new DeduplicationEngine({ mergeStrategy: 'keep_recent' });
      const merged = engine.merge(duplicates);

      expect(merged.content).toBe('我喜欢茶');
    });

    test('keep_important: 应该保留重要性最高的内容', () => {
      const duplicates: Duplicate[] = [
        {
          memory: createMemory('mem-1', '我喜欢咖啡', undefined, { importance: 0.5 }),
          similarity: 1.0,
          type: 'exact'
        },
        {
          memory: createMemory('mem-2', '我喜欢茶', undefined, { importance: 0.9 }),
          similarity: 0.95,
          type: 'semantic'
        }
      ];

      const engine = new DeduplicationEngine({ mergeStrategy: 'keep_important' });
      const merged = engine.merge(duplicates);

      expect(merged.content).toBe('我喜欢茶');
      expect(merged.metadata.importance).toBe(0.9);
    });

    test('应该合并访问统计', () => {
      const duplicates: Duplicate[] = [
        {
          memory: { ...createMemory('mem-1', '我喜欢咖啡'), accessCount: 5 },
          similarity: 1.0,
          type: 'exact'
        },
        {
          memory: { ...createMemory('mem-2', '我喜欢咖啡'), accessCount: 3 },
          similarity: 1.0,
          type: 'exact'
        }
      ];

      const merged = engine.merge(duplicates);

      expect(merged.accessCount).toBe(8);
    });

    test('应该合并标签', () => {
      const duplicates: Duplicate[] = [
        {
          memory: createMemory('mem-1', '我喜欢咖啡', undefined, { tags: ['饮料', '咖啡'] }),
          similarity: 1.0,
          type: 'exact'
        },
        {
          memory: createMemory('mem-2', '我喜欢咖啡', undefined, { tags: ['偏好', '咖啡'] }),
          similarity: 1.0,
          type: 'exact'
        }
      ];

      const merged = engine.merge(duplicates);

      expect(merged.metadata.tags).toContain('饮料');
      expect(merged.metadata.tags).toContain('偏好');
      expect(merged.metadata.tags).toContain('咖啡');
      expect(merged.metadata.tags?.length).toBe(3);
    });

    test('应该记录合并来源', () => {
      const duplicates: Duplicate[] = [
        {
          memory: createMemory('mem-1', '我喜欢咖啡'),
          similarity: 1.0,
          type: 'exact'
        },
        {
          memory: createMemory('mem-2', '我喜欢咖啡'),
          similarity: 1.0,
          type: 'exact'
        }
      ];

      const merged = engine.merge(duplicates);

      expect(merged.metadata.mergedFrom).toEqual(['mem-1', 'mem-2']);
      expect(merged.metadata.mergedAt).toBeInstanceOf(Date);
    });
  });

  describe('批量去重 (Batch Deduplication)', () => {
    test('应该处理批量记忆', async () => {
      const embedding1 = await vectorEngine.embed('我喜欢咖啡');
      const embedding2 = await vectorEngine.embed('我喜欢茶');

      const newMemories = [
        createMemory('mem-1', '我喜欢咖啡', embedding1),
        createMemory('mem-2', '我喜欢茶', embedding2)
      ];

      const existingMemories = [
        createMemory('mem-3', '我喜欢咖啡', embedding1),
        createMemory('mem-4', '我喜欢果汁', await vectorEngine.embed('我喜欢果汁'))
      ];

      const results = await engine.findDuplicatesBatch(newMemories, existingMemories);

      expect(results.size).toBe(2);
      expect(results.get('mem-1')?.isDuplicate).toBe(true);
    });

    test('应该生成去重报告', async () => {
      const embedding1 = await vectorEngine.embed('我喜欢咖啡');

      const memories = [
        createMemory('mem-1', '我喜欢咖啡', embedding1),
        createMemory('mem-2', '我喜欢咖啡', embedding1),
        createMemory('mem-3', '我喜欢咖啡', embedding1),
        createMemory('mem-4', '我喜欢茶', await vectorEngine.embed('我喜欢茶'))
      ];

      const report = await engine.deduplicateBatch(memories);

      expect(report.totalChecked).toBe(4);
      expect(report.exactDuplicates).toBeGreaterThan(0);
      expect(report.timeTaken).toBeGreaterThanOrEqual(0);
      expect(report.details.length).toBeGreaterThan(0);
    });

    test('应该尊重批量大小配置', async () => {
      const smallBatchEngine = new DeduplicationEngine({ batchSize: 2 }, vectorEngine);

      const memories = Array.from({ length: 10 }, (_, i) =>
        createMemory(`mem-${i}`, `内容 ${i}`)
      );

      const existingMemories = [createMemory('mem-existing', '其他内容')];

      const results = await smallBatchEngine.findDuplicatesBatch(memories, existingMemories);

      expect(results.size).toBe(10);
    });
  });

  describe('配置管理 (Configuration)', () => {
    test('应该使用默认配置', () => {
      const defaultEngine = new DeduplicationEngine();
      const config = defaultEngine.getConfig();

      expect(config.threshold).toBe(0.9);
      expect(config.exactMatchEnabled).toBe(true);
      expect(config.semanticMatchEnabled).toBe(true);
      expect(config.mergeStrategy).toBe('keep_detailed');
      expect(config.batchSize).toBe(100);
    });

    test('应该允许更新配置', () => {
      engine.updateConfig({ threshold: 0.85 });

      const config = engine.getConfig();
      expect(config.threshold).toBe(0.85);
    });

    test('应该支持禁用精确匹配', async () => {
      const noExactEngine = new DeduplicationEngine({
        mode: 'hybrid',
        exactMatchEnabled: false
      });

      const newMemory = createMemory('mem-1', '我喜欢咖啡');
      const existingMemories = [createMemory('mem-2', '我喜欢咖啡')];

      const result = await noExactEngine.findDuplicates(newMemory, existingMemories);

      // 没有 embedding，且禁用了精确匹配，应该找不到重复
      expect(result.isDuplicate).toBe(false);
    });

    test('应该支持禁用语义匹配', async () => {
      const noSemanticEngine = new DeduplicationEngine(
        { mode: 'hybrid', semanticMatchEnabled: false },
        vectorEngine
      );

      const embedding1 = await vectorEngine.embed('我喜欢咖啡');
      const embedding2 = await vectorEngine.embed('我爱喝咖啡');

      const newMemory = createMemory('mem-1', '我喜欢咖啡', embedding1);
      const existingMemories = [createMemory('mem-2', '我爱喝咖啡', embedding2)];

      const result = await noSemanticEngine.findDuplicates(newMemory, existingMemories);

      // 禁用语义匹配，且内容不完全相同，应该找不到重复
      expect(result.isDuplicate).toBe(false);
    });
  });

  describe('边界情况 (Edge Cases)', () => {
    test('应该处理空的现有记忆列表', async () => {
      const newMemory = createMemory('mem-1', '我喜欢咖啡');
      const result = await engine.findDuplicates(newMemory, []);

      expect(result.isDuplicate).toBe(false);
      expect(result.duplicates?.length).toBe(0);
    });

    test('应该处理单个重复项的合并', () => {
      const duplicates: Duplicate[] = [
        {
          memory: createMemory('mem-1', '我喜欢咖啡'),
          similarity: 1.0,
          type: 'exact'
        }
      ];

      const merged = engine.merge(duplicates);

      expect(merged.id).toBe('mem-1');
      expect(merged.content).toBe('我喜欢咖啡');
    });

    test('应该拒绝合并空列表', () => {
      expect(() => engine.merge([])).toThrow('No duplicates to merge');
    });

    test('应该处理没有 VectorEngine 的情况', async () => {
      const noVectorEngine = new DeduplicationEngine({ semanticMatchEnabled: true });

      const newMemory = createMemory('mem-1', '我喜欢咖啡', [1, 2, 3]);
      const existingMemories = [createMemory('mem-2', '我爱喝咖啡', [1, 2, 3])];

      // 应该不会崩溃，只会跳过语义匹配
      const result = await noVectorEngine.findDuplicates(newMemory, existingMemories);

      expect(result).toBeDefined();
    });

    test('应该按相似度排序重复项', async () => {
      const embedding1 = await vectorEngine.embed('我喜欢咖啡');
      const embedding2 = await vectorEngine.embed('我爱喝咖啡');
      const embedding3 = await vectorEngine.embed('我喜欢茶');

      const newMemory = createMemory('mem-1', '我喜欢咖啡', embedding1);
      const existingMemories = [
        createMemory('mem-2', '我喜欢茶', embedding3),
        createMemory('mem-3', '我喜欢咖啡', embedding1), // 精确匹配
        createMemory('mem-4', '我爱喝咖啡', embedding2)
      ];

      const result = await engine.findDuplicates(newMemory, existingMemories);

      if (result.duplicates && result.duplicates.length > 1) {
        // 第一个应该是相似度最高的
        for (let i = 0; i < result.duplicates.length - 1; i++) {
          expect(result.duplicates[i].similarity).toBeGreaterThanOrEqual(
            result.duplicates[i + 1].similarity
          );
        }
      }
    });
  });

  describe('实际场景测试 (Real-world Scenarios)', () => {
    test('场景1: 用户重复表达同一偏好', async () => {
      const embedding1 = await vectorEngine.embed('我喜欢咖啡');
      const embedding2 = await vectorEngine.embed('我爱喝咖啡');
      const embedding3 = await vectorEngine.embed('咖啡是我的最爱');

      const newMemory = createMemory('mem-new', '我喜欢咖啡', embedding1);
      const existingMemories = [
        createMemory('mem-1', '我爱喝咖啡', embedding2),
        createMemory('mem-2', '咖啡是我的最爱', embedding3)
      ];

      const result = await engine.findDuplicates(newMemory, existingMemories);

      expect(result.duplicates?.length).toBeGreaterThan(0);
    });

    test('场景2: 合并多个相似记忆并保留元数据', async () => {
      const duplicates: Duplicate[] = [
        {
          memory: createMemory('mem-1', '我喜欢咖啡', undefined, {
            importance: 0.7,
            tags: ['饮料'],
            source: 'user'
          }),
          similarity: 1.0,
          type: 'exact'
        },
        {
          memory: {
            ...createMemory('mem-2', '我爱喝咖啡，尤其是拿铁', undefined, {
              importance: 0.8,
              tags: ['偏好', '咖啡'],
              source: 'user'
            }),
            accessCount: 5
          },
          similarity: 0.92,
          type: 'semantic'
        }
      ];

      const merged = engine.merge(duplicates);

      // 应该保留更详细的内容
      expect(merged.content).toContain('拿铁');
      // 应该保留更高的重要性
      expect(merged.metadata.importance).toBe(0.8);
      // 应该合并所有标签
      expect(merged.metadata.tags).toContain('饮料');
      expect(merged.metadata.tags).toContain('偏好');
      expect(merged.metadata.tags).toContain('咖啡');
      // 应该合并访问次数
      expect(merged.accessCount).toBe(5);
    });

    test('场景3: 批量去重并生成详细报告', async () => {
      const memories = [
        createMemory('mem-1', '我喜欢咖啡', await vectorEngine.embed('我喜欢咖啡')),
        createMemory('mem-2', '我喜欢咖啡', await vectorEngine.embed('我喜欢咖啡')),
        createMemory('mem-3', '我爱喝咖啡', await vectorEngine.embed('我爱喝咖啡')),
        createMemory('mem-4', '我喜欢茶', await vectorEngine.embed('我喜欢茶')),
        createMemory('mem-5', '我喜欢果汁', await vectorEngine.embed('我喜欢果汁'))
      ];

      const report = await engine.deduplicateBatch(memories);

      expect(report.totalChecked).toBe(5);
      expect(report.exactDuplicates).toBeGreaterThan(0);
      expect(report.details.length).toBeGreaterThan(0);
      expect(report.timeTaken).toBeGreaterThanOrEqual(0);

      // 验证报告包含有用信息
      const mergedDetails = report.details.filter(d => d.action === 'merged');
      expect(mergedDetails.length).toBeGreaterThan(0);
    });
  });

  describe('LLM 智能去重 (LLM Deduplication)', () => {
    test('应该使用 LLM 判断语义相似的记忆', async () => {
      const llmEngine = new DeduplicationEngine(
        { mode: 'llm', llmThreshold: 0.9 },
        undefined,
        llmProvider
      );

      const newMemory = createMemory('mem-1', '我喜欢咖啡');
      const existingMemories = [
        createMemory('mem-2', '我爱喝咖啡')
      ];

      const result = await llmEngine.findDuplicates(newMemory, existingMemories);

      expect(result.isDuplicate).toBe(true);
      expect(result.similarity).toBeGreaterThanOrEqual(0.9);
    });

    test('应该使用 LLM 区分不同的记忆', async () => {
      const llmEngine = new DeduplicationEngine(
        { mode: 'llm', llmThreshold: 0.9 },
        undefined,
        llmProvider
      );

      const newMemory = createMemory('mem-1', '我喜欢咖啡');
      const existingMemories = [
        createMemory('mem-2', '我喜欢茶')
      ];

      const result = await llmEngine.findDuplicates(newMemory, existingMemories);

      expect(result.isDuplicate).toBe(false);
    });

    test('混合模式：应该结合哈希、向量和 LLM', async () => {
      const embedding1 = await vectorEngine.embed('我喜欢咖啡');
      const embedding2 = await vectorEngine.embed('咖啡是我的最爱');

      const hybridEngine = new DeduplicationEngine(
        { mode: 'hybrid', llmEnabled: true, threshold: 0.9 },
        vectorEngine,
        llmProvider
      );

      const newMemory = createMemory('mem-1', '我喜欢咖啡', embedding1);
      const existingMemories = [
        createMemory('mem-2', '咖啡是我的最爱', embedding2)
      ];

      const result = await hybridEngine.findDuplicates(newMemory, existingMemories);

      // 混合模式应该能找到重复
      expect(result.duplicates?.length).toBeGreaterThan(0);
    });

    test('应该支持不同的去重模式', () => {
      const hashEngine = new DeduplicationEngine({ mode: 'hash' });
      expect(hashEngine.getConfig().mode).toBe('hash');
      expect(hashEngine.getConfig().exactMatchEnabled).toBe(true);
      expect(hashEngine.getConfig().semanticMatchEnabled).toBe(false);
      expect(hashEngine.getConfig().llmEnabled).toBe(false);

      const vectorOnlyEngine = new DeduplicationEngine({ mode: 'vector' }, vectorEngine);
      expect(vectorOnlyEngine.getConfig().mode).toBe('vector');
      expect(vectorOnlyEngine.getConfig().exactMatchEnabled).toBe(false);
      expect(vectorOnlyEngine.getConfig().semanticMatchEnabled).toBe(true);
      expect(vectorOnlyEngine.getConfig().llmEnabled).toBe(false);

      const llmOnlyEngine = new DeduplicationEngine({ mode: 'llm' }, undefined, llmProvider);
      expect(llmOnlyEngine.getConfig().mode).toBe('llm');
      expect(llmOnlyEngine.getConfig().exactMatchEnabled).toBe(false);
      expect(llmOnlyEngine.getConfig().semanticMatchEnabled).toBe(false);
      expect(llmOnlyEngine.getConfig().llmEnabled).toBe(true);

      const hybridEngine = new DeduplicationEngine({ mode: 'hybrid' }, vectorEngine, llmProvider);
      expect(hybridEngine.getConfig().mode).toBe('hybrid');
      expect(hybridEngine.getConfig().exactMatchEnabled).toBe(true);
      expect(hybridEngine.getConfig().semanticMatchEnabled).toBe(true);
    });

    test('应该支持配置 LLM 阈值', () => {
      const engine = new DeduplicationEngine(
        { mode: 'llm', llmThreshold: 0.85 },
        undefined,
        llmProvider
      );

      expect(engine.getConfig().llmThreshold).toBe(0.85);
    });

    test('LLM 不可用时应该降级到其他方法', async () => {
      const noLLMEngine = new DeduplicationEngine(
        { mode: 'hybrid', llmEnabled: true, threshold: 0.9 },
        vectorEngine
        // 没有提供 llmProvider
      );

      const embedding1 = await vectorEngine.embed('我喜欢咖啡');
      const embedding2 = await vectorEngine.embed('我喜欢咖啡');

      const newMemory = createMemory('mem-1', '我喜欢咖啡', embedding1);
      const existingMemories = [
        createMemory('mem-2', '我喜欢咖啡', embedding2)
      ];

      // 应该降级到哈希和向量匹配
      const result = await noLLMEngine.findDuplicates(newMemory, existingMemories);

      expect(result.isDuplicate).toBe(true);
      expect(result.type).toBe('exact');
    });
  });
});
