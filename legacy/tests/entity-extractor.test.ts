/**
 * Entity Extractor Tests
 */

import { EntityExtractor } from '../../src/intelligence/EntityExtractor';
import { OpenAIProvider } from '../../src/intelligence/OpenAIProvider';

describe('EntityExtractor', () => {
  describe('Mock Mode', () => {
    let extractor: EntityExtractor;

    beforeEach(() => {
      extractor = new EntityExtractor({ mockMode: true });
    });

    it('should extract person entities', async () => {
      const result = await extractor.extract('Alice is a software engineer');

      expect(result.entities).toHaveLength(1);
      expect(result.entities[0].type).toBe('Person');
      expect(result.entities[0].name).toBe('Alice');
      expect(result.text).toBe('Alice is a software engineer');
    });

    it('should extract organization entities', async () => {
      const result = await extractor.extract('Google is a tech company');

      expect(result.entities).toHaveLength(1);
      expect(result.entities[0].type).toBe('Organization');
      expect(result.entities[0].name).toBe('Google');
    });

    it('should extract location entities', async () => {
      const result = await extractor.extract('I live in San Francisco');

      expect(result.entities).toHaveLength(1);
      expect(result.entities[0].type).toBe('Location');
      expect(result.entities[0].name).toBe('San Francisco');
    });

    it('should extract multiple entities', async () => {
      const result = await extractor.extract('Alice works at Google in San Francisco');

      expect(result.entities.length).toBeGreaterThanOrEqual(2);

      const types = result.entities.map(e => e.type);
      expect(types).toContain('Person');
      expect(types).toContain('Organization');
    });

    it('should extract Chinese entities', async () => {
      const extractor = new EntityExtractor({ mockMode: true, language: 'zh' });
      const result = await extractor.extract('张三在谷歌工作，住在北京');

      expect(result.entities.length).toBeGreaterThanOrEqual(2);

      const names = result.entities.map(e => e.name);
      expect(names).toContain('张三');
      expect(names).toContain('北京');
    });

    it('should return empty array for text without entities', async () => {
      const result = await extractor.extract('The weather is nice today');

      expect(result.entities).toHaveLength(0);
    });

    it('should include processing time', async () => {
      const result = await extractor.extract('Alice works at Google');

      expect(result.processingTime).toBeDefined();
      expect(result.processingTime).toBeGreaterThanOrEqual(0);
    });

    it('should generate unique IDs for entities', async () => {
      const result = await extractor.extract('Alice works at Google');

      const ids = result.entities.map(e => e.id);
      const uniqueIds = new Set(ids);

      expect(uniqueIds.size).toBe(ids.length);
    });

    it('should include empty properties by default', async () => {
      const result = await extractor.extract('Alice is here');

      expect(result.entities[0].properties).toBeDefined();
      expect(result.entities[0].properties).toEqual({});
    });
  });

  describe('LLM Mode', () => {
    it('should throw error if LLM provider is not configured', async () => {
      const extractor = new EntityExtractor({ mockMode: false });

      await expect(extractor.extract('test')).rejects.toThrow(
        'LLM provider is required for entity extraction'
      );
    });

    it('should use LLM provider when configured', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({
          entities: [
            { type: 'Person', name: 'John', properties: {} },
            { type: 'Organization', name: 'Microsoft', properties: {} }
          ]
        }))
      };

      const extractor = new EntityExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('John works at Microsoft');

      expect(mockLLM.generate).toHaveBeenCalled();
      expect(result.entities).toHaveLength(2);
      expect(result.entities[0].name).toBe('John');
      expect(result.entities[1].name).toBe('Microsoft');
    });

    it('should handle LLM errors gracefully', async () => {
      const mockLLM = {
        generate: jest.fn().mockRejectedValue(new Error('API error'))
      };

      const extractor = new EntityExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('test text');

      expect(result.entities).toHaveLength(0);
      expect(result.text).toBe('test text');
    });

    it('should handle invalid JSON from LLM', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue('invalid json')
      };

      const extractor = new EntityExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('test text');

      expect(result.entities).toHaveLength(0);
    });

    it('should filter out entities without required fields', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({
          entities: [
            { type: 'Person', name: 'John' },
            { type: 'Person' },  // missing name
            { name: 'Jane' },    // missing type
            { type: 'Organization', name: 'Google' }
          ]
        }))
      };

      const extractor = new EntityExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('test');

      expect(result.entities).toHaveLength(2);
      expect(result.entities[0].name).toBe('John');
      expect(result.entities[1].name).toBe('Google');
    });
  });

  describe('Language Support', () => {
    it('should use Chinese prompts when language is zh', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({ entities: [] }))
      };

      const extractor = new EntityExtractor({
        llm: mockLLM as any,
        mockMode: false,
        language: 'zh'
      });

      await extractor.extract('测试文本');

      const prompt = mockLLM.generate.mock.calls[0][0];
      expect(prompt).toContain('从以下文本中提取实体');
      expect(prompt).toContain('人物');
    });

    it('should use English prompts by default', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({ entities: [] }))
      };

      const extractor = new EntityExtractor({
        llm: mockLLM as any,
        mockMode: false,
        language: 'en'
      });

      await extractor.extract('test text');

      const prompt = mockLLM.generate.mock.calls[0][0];
      expect(prompt).toContain('Extract entities from the following text');
      expect(prompt).toContain('Person');
    });
  });
});
