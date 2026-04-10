/**
 * Unit tests for FactExtractor
 */

import { FactExtractor } from '../../src/intelligence/FactExtractor';
import type {
  LLMProvider
} from '../../src/intelligence/types';

describe('FactExtractor', () => {
  describe('hasValue', () => {
    let extractor: FactExtractor;

    beforeEach(() => {
      extractor = new FactExtractor({ mockMode: true });
    });

    it('should return false for greetings', () => {
      expect(extractor.hasValue('你好')).toBe(false);
      expect(extractor.hasValue('hello')).toBe(false);
      expect(extractor.hasValue('Hi')).toBe(false);
      expect(extractor.hasValue('嗨')).toBe(false);
    });

    it('should return false for acknowledgments', () => {
      expect(extractor.hasValue('好的')).toBe(false);
      expect(extractor.hasValue('ok')).toBe(false);
      expect(extractor.hasValue('明白')).toBe(false);
      expect(extractor.hasValue('收到')).toBe(false);
      expect(extractor.hasValue('嗯')).toBe(false);
    });

    it('should return false for laughter', () => {
      expect(extractor.hasValue('哈哈')).toBe(false);
      expect(extractor.hasValue('呵呵')).toBe(false);
      expect(extractor.hasValue('haha')).toBe(false);
      expect(extractor.hasValue('哈哈哈哈')).toBe(false);
    });

    it('should return false for farewells', () => {
      expect(extractor.hasValue('再见')).toBe(false);
      expect(extractor.hasValue('bye')).toBe(false);
      expect(extractor.hasValue('拜拜')).toBe(false);
    });

    it('should return false for empty or very short messages', () => {
      expect(extractor.hasValue('')).toBe(false);
      expect(extractor.hasValue('  ')).toBe(false);
      expect(extractor.hasValue('a')).toBe(false);
      expect(extractor.hasValue('?')).toBe(false);
    });

    it('should return true for meaningful messages', () => {
      expect(extractor.hasValue('我喜欢咖啡')).toBe(true);
      expect(extractor.hasValue('I like coffee')).toBe(true);
      expect(extractor.hasValue('我在北京工作')).toBe(true);
      expect(extractor.hasValue('My name is John')).toBe(true);
    });
  });

  describe('extract - mock mode', () => {
    let extractor: FactExtractor;

    beforeEach(() => {
      extractor = new FactExtractor({ mockMode: true });
    });

    it('should return empty facts for trivial messages', async () => {
      const result = await extractor.extract('你好');
      expect(result.hasValue).toBe(false);
      expect(result.facts).toHaveLength(0);
    });

    it('should extract preference facts', async () => {
      const result = await extractor.extract('我喜欢喝咖啡');
      expect(result.hasValue).toBe(true);
      expect(result.facts.length).toBeGreaterThan(0);
      expect(result.facts[0].type).toBe('preference');
      expect(result.facts[0].content).toContain('喜欢');
    });

    it('should extract location facts', async () => {
      const result = await extractor.extract('我在北京工作');
      expect(result.hasValue).toBe(true);
      expect(result.facts.length).toBeGreaterThan(0);

      const locationFact = result.facts.find((f: any) => f.category === 'location');
      expect(locationFact).toBeDefined();
    });

    it('should extract entity facts (names)', async () => {
      const result = await extractor.extract('我叫张三');
      expect(result.hasValue).toBe(true);
      expect(result.facts.length).toBeGreaterThan(0);
      expect(result.facts[0].type).toBe('entity');
      expect(result.facts[0].category).toBe('personal');
    });

    it('should extract work-related facts', async () => {
      const result = await extractor.extract('我在Google工作');
      expect(result.hasValue).toBe(true);
      expect(result.facts.length).toBeGreaterThan(0);

      const workFact = result.facts.find((f: any) => f.category === 'work');
      expect(workFact).toBeDefined();
    });

    it('should assign importance scores', async () => {
      const result = await extractor.extract('我喜欢咖啡');
      expect(result.facts.length).toBeGreaterThan(0);
      expect(result.facts[0].importance).toBeGreaterThanOrEqual(0);
      expect(result.facts[0].importance).toBeLessThanOrEqual(1);
    });

    it('should include processing time', async () => {
      const result = await extractor.extract('我喜欢咖啡');
      expect(result.processingTime).toBeDefined();
      expect(result.processingTime).toBeGreaterThanOrEqual(0);
    });

    it('should filter facts by minimum importance', async () => {
      const result = await extractor.extract('我喜欢咖啡', {
        minImportance: 0.9
      });

      // All returned facts should meet the threshold
      result.facts.forEach((fact: any) => {
        expect(fact.importance).toBeGreaterThanOrEqual(0.9);
      });
    });
  });

  describe('extractBatch', () => {
    let extractor: FactExtractor;

    beforeEach(() => {
      extractor = new FactExtractor({ mockMode: true, enableBatch: true });
    });

    it('should process multiple messages', async () => {
      const messages = [
        '我喜欢咖啡',
        '我在北京工作',
        '你好'
      ];

      const results = await extractor.extractBatch(messages);
      expect(results).toHaveLength(3);
      expect(results[0].hasValue).toBe(true);
      expect(results[1].hasValue).toBe(true);
      expect(results[2].hasValue).toBe(false);
    });

    it('should handle empty batch', async () => {
      const results = await extractor.extractBatch([]);
      expect(results).toHaveLength(0);
    });
  });

  describe('extract - LLM mode', () => {
    let mockLLM: jest.Mocked<LLMProvider>;
    let extractor: FactExtractor;

    beforeEach(() => {
      mockLLM = {
        generate: jest.fn()
      };
      extractor = new FactExtractor({ llm: mockLLM, mockMode: false });
    });

    it('should call LLM with proper prompt', async () => {
      mockLLM.generate.mockResolvedValue(JSON.stringify({
        facts: [
          {
            type: 'preference',
            content: '喜欢喝咖啡',
            category: 'beverage',
            importance: 0.7,
            confidence: 0.95
          }
        ]
      }));

      const result = await extractor.extract('我喜欢喝咖啡');

      expect(mockLLM.generate).toHaveBeenCalledWith(
        expect.stringContaining('我喜欢喝咖啡'),
        expect.objectContaining({
          temperature: 0.3,
          responseFormat: 'json_object'
        })
      );

      expect(result.hasValue).toBe(true);
      expect(result.facts).toHaveLength(1);
      expect(result.facts[0].type).toBe('preference');
      expect(result.facts[0].content).toBe('喜欢喝咖啡');
    });

    it('should handle LLM errors gracefully', async () => {
      mockLLM.generate.mockRejectedValue(new Error('LLM error'));

      const result = await extractor.extract('我喜欢咖啡');

      expect(result.hasValue).toBe(false);
      expect(result.facts).toHaveLength(0);
    });

    it('should validate LLM response', async () => {
      mockLLM.generate.mockResolvedValue(JSON.stringify({
        facts: [
          {
            type: 'preference',
            content: '喜欢咖啡',
            category: 'beverage',
            importance: 0.8,
            confidence: 0.9
          },
          {
            type: 'invalid_type', // Invalid type
            content: 'test',
            category: 'food',
            importance: 0.5
          },
          {
            type: 'preference',
            content: '', // Empty content
            category: 'food',
            importance: 0.5
          }
        ]
      }));

      const result = await extractor.extract('我喜欢咖啡');

      // Should only include valid facts
      expect(result.facts).toHaveLength(1);
      expect(result.facts[0].type).toBe('preference');
    });

    it('should normalize importance scores', async () => {
      mockLLM.generate.mockResolvedValue(JSON.stringify({
        facts: [
          {
            type: 'preference',
            content: '喜欢咖啡',
            category: 'beverage',
            importance: 1.5, // Out of range - should be normalized to 1.0
            confidence: 0.9
          },
          {
            type: 'preference',
            content: '不喜欢茶',
            category: 'beverage',
            importance: -0.5, // Out of range - should be normalized to 0.0
            confidence: 0.8
          }
        ]
      }));

      const result = await extractor.extract('我喜欢咖啡但不喜欢茶', {
        minImportance: 0 // Allow all importance levels
      });

      // Should have normalized the scores
      expect(result.facts.length).toBe(2);
      expect(result.facts[0].importance).toBe(1.0); // Clamped to max
      expect(result.facts[1].importance).toBe(0.0); // Clamped to min
    });

    it('should throw error if LLM not provided', async () => {
      const extractorNoLLM = new FactExtractor({ mockMode: false });

      await expect(
        extractorNoLLM.extract('我喜欢咖啡')
      ).rejects.toThrow('LLM provider is required');
    });
  });

  describe('complex scenarios', () => {
    let extractor: FactExtractor;

    beforeEach(() => {
      extractor = new FactExtractor({ mockMode: true });
    });

    it('should handle multiple facts in one message', async () => {
      const result = await extractor.extract('我叫张三，在北京工作，喜欢喝咖啡');

      expect(result.hasValue).toBe(true);
      expect(result.facts.length).toBeGreaterThan(0);
    });

    it('should handle mixed language messages', async () => {
      const result = await extractor.extract('I like coffee and 我在北京');

      expect(result.hasValue).toBe(true);
      expect(result.facts.length).toBeGreaterThan(0);
    });

    it('should preserve original message', async () => {
      const message = '我喜欢咖啡';
      const result = await extractor.extract(message);

      expect(result.originalMessage).toBe(message);
    });
  });

  describe('configuration', () => {
    it('should use custom minImportance from config', async () => {
      const extractor = new FactExtractor({
        mockMode: true,
        minImportance: 0.8
      });

      const result = await extractor.extract('我喜欢咖啡');

      // Facts below 0.8 should be filtered
      result.facts.forEach((fact: any) => {
        expect(fact.importance).toBeGreaterThanOrEqual(0.8);
      });
    });

    it('should support batch processing toggle', async () => {
      const extractorNoBatch = new FactExtractor({
        mockMode: true,
        enableBatch: false
      });

      const messages = ['msg1', 'msg2'];
      const results = await extractorNoBatch.extractBatch(messages);

      expect(results).toHaveLength(2);
    });
  });
});
