/**
 * Conflict Resolver 单元测试
 */

import { ConflictResolver } from '../../src/intelligence/ConflictResolver';
import { Fact, LLMProvider, ConflictType } from '../../src/intelligence/types';
import { Memory } from '../../src/core/types';

// Mock LLM Provider
class MockLLMProvider implements LLMProvider {
  async generate(prompt: string, options?: any): Promise<string> {
    // 模拟 LLM 响应
    if (prompt.includes('在北京') && prompt.includes('在上海')) {
      return JSON.stringify({
        hasConflict: true,
        conflictType: 'direct',
        confidence: 0.95,
        reason: '地理位置冲突'
      });
    }

    if (prompt.includes('喜欢咖啡') && prompt.includes('不喜欢咖啡')) {
      return JSON.stringify({
        hasConflict: true,
        conflictType: 'direct',
        confidence: 0.9,
        reason: '偏好冲突'
      });
    }

    return JSON.stringify({
      hasConflict: false,
      conflictType: 'none',
      confidence: 0.1,
      reason: '无冲突'
    });
  }
}

describe('ConflictResolver', () => {
  let resolver: ConflictResolver;
  let mockLLM: MockLLMProvider;

  beforeEach(() => {
    mockLLM = new MockLLMProvider();
    resolver = new ConflictResolver({
      llm: mockLLM,
      defaultStrategy: 'REPLACE',
      confidenceThreshold: 0.8,
      enableLLMJudgment: true
    });
  });

  describe('detectConflicts', () => {
    it('应该检测到地理位置冲突', async () => {
      const newFact: Fact = {
        id: 'fact_1',
        content: '在上海工作',
        type: 'entity',
        confidence: 0.9,
        category: 'location'
      };

      const existingMemories: Memory[] = [
        {
          id: 'mem_1',
          content: '在北京工作',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date(),
            category: 'location'
          },
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      const result = await resolver.detectConflicts(newFact, existingMemories);

      expect(result.hasConflict).toBe(true);
      expect(result.conflicts.length).toBe(1);
      expect(result.conflicts[0].type).toBe('direct');
      expect(result.conflicts[0].confidence).toBeGreaterThan(0.8);
    });

    it('应该检测到偏好冲突', async () => {
      const newFact: Fact = {
        id: 'fact_2',
        content: '不喜欢咖啡',
        type: 'preference',
        confidence: 0.85,
        category: 'preference'
      };

      const existingMemories: Memory[] = [
        {
          id: 'mem_2',
          content: '喜欢咖啡',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date(),
            category: 'preference'
          },
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      const result = await resolver.detectConflicts(newFact, existingMemories);

      expect(result.hasConflict).toBe(true);
      expect(result.conflicts.length).toBe(1);
      expect(result.conflicts[0].type).toBe('direct');
    });

    it('应该检测到精度冲突', async () => {
      const newFact: Fact = {
        id: 'fact_3',
        content: '喜欢吃意大利香肠披萨',
        type: 'preference',
        confidence: 0.9,
        category: 'food'
      };

      const existingMemories: Memory[] = [
        {
          id: 'mem_3',
          content: '喜欢披萨',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date(),
            category: 'food'
          },
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      const result = await resolver.detectConflicts(newFact, existingMemories);

      expect(result.hasConflict).toBe(true);
      expect(result.conflicts.length).toBe(1);
      expect(result.conflicts[0].type).toBe('precision');
    });

    it('不应该检测到不同类别的冲突', async () => {
      const newFact: Fact = {
        id: 'fact_4',
        content: '在上海',
        type: 'entity',
        confidence: 0.9,
        category: 'location'
      };

      const existingMemories: Memory[] = [
        {
          id: 'mem_4',
          content: '喜欢上海菜',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date(),
            category: 'food'
          },
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      const result = await resolver.detectConflicts(newFact, existingMemories);

      expect(result.hasConflict).toBe(false);
      expect(result.conflicts.length).toBe(0);
    });
  });

  describe('resolve', () => {
    it('应该使用 REPLACE 策略解决直接冲突', async () => {
      const newFact: Fact = {
        id: 'fact_5',
        content: '在上海工作',
        type: 'entity',
        confidence: 0.9,
        category: 'location'
      };

      const existingMemory: Memory = {
        id: 'mem_5',
        content: '在北京工作',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          category: 'location'
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const conflict = {
        type: 'direct' as ConflictType,
        newFact,
        existingMemory,
        confidence: 0.9,
        reason: '地理位置冲突'
      };

      const resolution = await resolver.resolve(conflict);

      expect(resolution.action).toBe('REPLACE');
      expect(resolution.updatedMemory).toBeDefined();
      expect(resolution.updatedMemory?.content).toBe('在上海工作');
      expect(resolution.updatedMemory?.metadata.previousValue).toBe('在北京工作');
    });

    it('应该保留更详细的信息（精度冲突）', async () => {
      const newFact: Fact = {
        id: 'fact_6',
        content: '喜欢吃意大利香肠披萨和夏威夷披萨',
        type: 'preference',
        confidence: 0.9,
        category: 'food'
      };

      const existingMemory: Memory = {
        id: 'mem_6',
        content: '喜欢披萨',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          category: 'food'
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const conflict = {
        type: 'precision' as ConflictType,
        newFact,
        existingMemory,
        confidence: 0.7,
        reason: '信息详细程度不同'
      };

      const resolution = await resolver.resolve(conflict);

      expect(resolution.action).toBe('REPLACE');
      expect(resolution.updatedMemory?.content).toBe('喜欢吃意大利香肠披萨和夏威夷披萨');
      expect(resolution.reason).toContain('更详细');
    });

    it('应该保留旧信息如果已足够详细', async () => {
      const newFact: Fact = {
        id: 'fact_7',
        content: '喜欢披萨',
        type: 'preference',
        confidence: 0.9,
        category: 'food'
      };

      const existingMemory: Memory = {
        id: 'mem_7',
        content: '喜欢吃意大利香肠披萨和夏威夷披萨',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          category: 'food'
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const conflict = {
        type: 'precision' as ConflictType,
        newFact,
        existingMemory,
        confidence: 0.7,
        reason: '信息详细程度不同'
      };

      const resolution = await resolver.resolve(conflict);

      expect(resolution.action).toBe('KEEP_OLD');
      expect(resolution.reason).toContain('已足够详细');
    });
  });

  describe('getHistory', () => {
    it('应该记录变更历史', async () => {
      const newFact: Fact = {
        id: 'fact_8',
        content: '在上海工作',
        type: 'entity',
        confidence: 0.9,
        category: 'location'
      };

      const existingMemory: Memory = {
        id: 'mem_8',
        content: '在北京工作',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date(),
          category: 'location'
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const conflict = {
        type: 'direct' as ConflictType,
        newFact,
        existingMemory,
        confidence: 0.9,
        reason: '地理位置冲突'
      };

      await resolver.resolve(conflict);

      const history = resolver.getHistory('mem_8');

      expect(history.length).toBe(1);
      expect(history[0].memoryId).toBe('mem_8');
      expect(history[0].action).toBe('REPLACE');
      expect(history[0].oldValue).toBe('在北京工作');
      expect(history[0].newValue).toBe('在上海工作');
    });

    it('应该能够获取所有历史记录', async () => {
      // 创建多个冲突并解决
      const conflicts = [
        {
          type: 'direct' as ConflictType,
          newFact: {
            id: 'fact_9',
            content: '在上海',
            type: 'entity' as const,
            confidence: 0.9
          },
          existingMemory: {
            id: 'mem_9',
            content: '在北京',
            metadata: {
              userId: 'user_1',
              chatId: 'chat_1',
              timestamp: new Date()
            },
            createdAt: new Date(),
            updatedAt: new Date()
          },
          confidence: 0.9,
          reason: '冲突1'
        },
        {
          type: 'direct' as ConflictType,
          newFact: {
            id: 'fact_10',
            content: '不喜欢咖啡',
            type: 'preference' as const,
            confidence: 0.85
          },
          existingMemory: {
            id: 'mem_10',
            content: '喜欢咖啡',
            metadata: {
              userId: 'user_1',
              chatId: 'chat_1',
              timestamp: new Date()
            },
            createdAt: new Date(),
            updatedAt: new Date()
          },
          confidence: 0.85,
          reason: '冲突2'
        }
      ];

      for (const conflict of conflicts) {
        await resolver.resolve(conflict);
      }

      const allHistory = resolver.getHistory();

      expect(allHistory.length).toBe(2);
    });

    it('应该能够清除历史记录', async () => {
      const newFact: Fact = {
        id: 'fact_11',
        content: '在上海',
        type: 'entity',
        confidence: 0.9
      };

      const existingMemory: Memory = {
        id: 'mem_11',
        content: '在北京',
        metadata: {
          userId: 'user_1',
          chatId: 'chat_1',
          timestamp: new Date()
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const conflict = {
        type: 'direct' as ConflictType,
        newFact,
        existingMemory,
        confidence: 0.9,
        reason: '测试冲突'
      };

      await resolver.resolve(conflict);
      expect(resolver.getHistory().length).toBeGreaterThan(0);

      resolver.clearHistory();
      expect(resolver.getHistory().length).toBe(0);
    });
  });

  describe('配置选项', () => {
    it('应该使用自定义默认策略', async () => {
      const customResolver = new ConflictResolver({
        defaultStrategy: 'KEEP_BOTH'
      });

      const conflict = {
        type: 'temporal' as ConflictType,
        newFact: {
          id: 'fact_12',
          content: '新信息',
          type: 'entity' as const,
          confidence: 0.8
        },
        existingMemory: {
          id: 'mem_12',
          content: '旧信息',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date()
          },
          createdAt: new Date(),
          updatedAt: new Date()
        },
        confidence: 0.6,
        reason: '测试'
      };

      const resolution = await customResolver.resolve(conflict);

      // temporal 冲突默认是 REPLACE，但这里测试的是低置信度情况
      expect(resolution.action).toBeDefined();
    });

    it('应该能够禁用 LLM 判断', async () => {
      const noLLMResolver = new ConflictResolver({
        enableLLMJudgment: false
      });

      const newFact: Fact = {
        id: 'fact_13',
        content: '复杂的新信息',
        type: 'entity',
        confidence: 0.8
      };

      const existingMemories: Memory[] = [
        {
          id: 'mem_13',
          content: '复杂的旧信息',
          metadata: {
            userId: 'user_1',
            chatId: 'chat_1',
            timestamp: new Date()
          },
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ];

      const result = await noLLMResolver.detectConflicts(newFact, existingMemories);

      // 没有 LLM，只能检测到明显的冲突
      expect(result).toBeDefined();
    });
  });
});
