/**
 * Relationship Extractor Tests
 */

import { RelationshipExtractor } from '../../src/intelligence/RelationshipExtractor';

describe('RelationshipExtractor', () => {
  describe('Mock Mode', () => {
    let extractor: RelationshipExtractor;

    beforeEach(() => {
      extractor = new RelationshipExtractor({ mockMode: true });
    });

    it('should extract WORKS_AT relationship', async () => {
      const result = await extractor.extract('Alice works at Google');

      expect(result.entities.length).toBeGreaterThanOrEqual(2);
      expect(result.relationships).toHaveLength(1);
      expect(result.relationships[0].type).toBe('WORKS_AT');
    });

    it('should extract LIVES_IN relationship', async () => {
      const result = await extractor.extract('Alice lives in San Francisco');

      expect(result.entities.length).toBeGreaterThanOrEqual(2);
      expect(result.relationships).toHaveLength(1);
      expect(result.relationships[0].type).toBe('LIVES_IN');
    });

    it('should extract multiple relationships', async () => {
      const result = await extractor.extract('Alice works at Google and lives in San Francisco');

      expect(result.entities.length).toBeGreaterThanOrEqual(3);
      expect(result.relationships.length).toBeGreaterThanOrEqual(2);

      const types = result.relationships.map(r => r.type);
      expect(types).toContain('WORKS_AT');
      expect(types).toContain('LIVES_IN');
    });

    it('should extract Chinese relationships', async () => {
      const extractor = new RelationshipExtractor({ mockMode: true, language: 'zh' });
      const result = await extractor.extract('张三在谷歌工作，住在北京');

      expect(result.entities.length).toBeGreaterThanOrEqual(2);
      expect(result.relationships.length).toBeGreaterThanOrEqual(1);

      const entityNames = result.entities.map(e => e.name);
      expect(entityNames).toContain('张三');
    });

    it('should return empty arrays for text without relationships', async () => {
      const result = await extractor.extract('The weather is nice today');

      expect(result.entities).toHaveLength(0);
      expect(result.relationships).toHaveLength(0);
    });

    it('should link relationships to entity IDs', async () => {
      const result = await extractor.extract('Alice works at Google');

      if (result.relationships.length > 0) {
        const rel = result.relationships[0];
        const sourceEntity = result.entities.find(e => e.id === rel.source);
        const targetEntity = result.entities.find(e => e.id === rel.target);

        expect(sourceEntity).toBeDefined();
        expect(targetEntity).toBeDefined();
      }
    });

    it('should include processing time', async () => {
      const result = await extractor.extract('Alice works at Google');

      expect(result.processingTime).toBeDefined();
      expect(result.processingTime).toBeGreaterThanOrEqual(0);
    });

    it('should generate unique IDs for relationships', async () => {
      const result = await extractor.extract('Alice works at Google and lives in San Francisco');

      const ids = result.relationships.map(r => r.id);
      const uniqueIds = new Set(ids);

      expect(uniqueIds.size).toBe(ids.length);
    });

    it('should include empty properties by default', async () => {
      const result = await extractor.extract('Alice works at Google');

      if (result.relationships.length > 0) {
        expect(result.relationships[0].properties).toBeDefined();
        expect(result.relationships[0].properties).toEqual({});
      }
    });

    it('should extract entities even without relationships', async () => {
      const result = await extractor.extract('Alice and Google');

      expect(result.entities.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('LLM Mode', () => {
    it('should throw error if LLM provider is not configured', async () => {
      const extractor = new RelationshipExtractor({ mockMode: false });

      await expect(extractor.extract('test')).rejects.toThrow(
        'LLM provider is required for relationship extraction'
      );
    });

    it('should use LLM provider when configured', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({
          entities: [
            { type: 'Person', name: 'John', properties: {} },
            { type: 'Organization', name: 'Microsoft', properties: {} }
          ],
          relationships: [
            { type: 'WORKS_AT', source: 'John', target: 'Microsoft', properties: {} }
          ]
        }))
      };

      const extractor = new RelationshipExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('John works at Microsoft');

      expect(mockLLM.generate).toHaveBeenCalled();
      expect(result.entities).toHaveLength(2);
      expect(result.relationships).toHaveLength(1);
      expect(result.relationships[0].type).toBe('WORKS_AT');
    });

    it('should handle LLM errors gracefully', async () => {
      const mockLLM = {
        generate: jest.fn().mockRejectedValue(new Error('API error'))
      };

      const extractor = new RelationshipExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('test text');

      expect(result.entities).toHaveLength(0);
      expect(result.relationships).toHaveLength(0);
      expect(result.text).toBe('test text');
    });

    it('should handle invalid JSON from LLM', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue('invalid json')
      };

      const extractor = new RelationshipExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('test text');

      expect(result.entities).toHaveLength(0);
      expect(result.relationships).toHaveLength(0);
    });

    it('should filter out relationships without required fields', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({
          entities: [
            { type: 'Person', name: 'John' },
            { type: 'Organization', name: 'Microsoft' }
          ],
          relationships: [
            { type: 'WORKS_AT', source: 'John', target: 'Microsoft' },
            { type: 'WORKS_AT', source: 'John' },  // missing target
            { source: 'John', target: 'Microsoft' },  // missing type
            { type: 'KNOWS', source: 'John', target: 'Jane' }
          ]
        }))
      };

      const extractor = new RelationshipExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('test');

      expect(result.relationships).toHaveLength(2);
      expect(result.relationships[0].type).toBe('WORKS_AT');
      expect(result.relationships[1].type).toBe('KNOWS');
    });

    it('should map entity names to IDs in relationships', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({
          entities: [
            { type: 'Person', name: 'John', properties: {} },
            { type: 'Organization', name: 'Microsoft', properties: {} }
          ],
          relationships: [
            { type: 'WORKS_AT', source: 'John', target: 'Microsoft', properties: {} }
          ]
        }))
      };

      const extractor = new RelationshipExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('test');

      const johnEntity = result.entities.find(e => e.name === 'John');
      const msEntity = result.entities.find(e => e.name === 'Microsoft');

      expect(result.relationships[0].source).toBe(johnEntity?.id);
      expect(result.relationships[0].target).toBe(msEntity?.id);
    });

    it('should keep original names if entity not found', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({
          entities: [
            { type: 'Person', name: 'John', properties: {} }
          ],
          relationships: [
            { type: 'KNOWS', source: 'John', target: 'Unknown', properties: {} }
          ]
        }))
      };

      const extractor = new RelationshipExtractor({
        llm: mockLLM as any,
        mockMode: false
      });

      const result = await extractor.extract('test');

      expect(result.relationships[0].target).toBe('Unknown');
    });
  });

  describe('Language Support', () => {
    it('should use Chinese prompts when language is zh', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({
          entities: [],
          relationships: []
        }))
      };

      const extractor = new RelationshipExtractor({
        llm: mockLLM as any,
        mockMode: false,
        language: 'zh'
      });

      await extractor.extract('测试文本');

      const prompt = mockLLM.generate.mock.calls[0][0];
      expect(prompt).toContain('从以下文本中提取实体和它们之间的关系');
      expect(prompt).toContain('工作于');
    });

    it('should use English prompts by default', async () => {
      const mockLLM = {
        generate: jest.fn().mockResolvedValue(JSON.stringify({
          entities: [],
          relationships: []
        }))
      };

      const extractor = new RelationshipExtractor({
        llm: mockLLM as any,
        mockMode: false,
        language: 'en'
      });

      await extractor.extract('test text');

      const prompt = mockLLM.generate.mock.calls[0][0];
      expect(prompt).toContain('Extract entities and relationships');
      expect(prompt).toContain('WORKS_AT');
    });
  });

  describe('Integration', () => {
    it('should extract complex scenario', async () => {
      const extractor = new RelationshipExtractor({ mockMode: true });
      const result = await extractor.extract(
        'Alice works at Google in San Francisco'
      );

      expect(result.entities.length).toBeGreaterThanOrEqual(2);
      expect(result.text).toBe('Alice works at Google in San Francisco');
    });

    it('should handle empty text', async () => {
      const extractor = new RelationshipExtractor({ mockMode: true });
      const result = await extractor.extract('');

      expect(result.entities).toHaveLength(0);
      expect(result.relationships).toHaveLength(0);
      expect(result.text).toBe('');
    });
  });
});
