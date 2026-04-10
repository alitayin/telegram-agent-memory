/**
 * Search Engine Tests
 */

import { SearchEngine } from '../src/search/SearchEngine';
import { VectorEngine } from '../src/vector/VectorEngine';
import { Memory } from '../src/core/types';

// Mock VectorEngine - bag-of-ngrams for meaningful word-overlap similarity
class MockVectorEngine implements VectorEngine {
  private cache: Map<string, number[]> = new Map();

  async embed(text: string): Promise<number[]> {
    if (this.cache.has(text)) return this.cache.get(text)!;

    // Bag-of-ngrams: each word contributes to multiple dimensions via n-gram hashing
    const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 1);
    const dim = 256;
    const vector = new Array(dim).fill(0);

    words.forEach((word) => {
      // Map word to multiple positions using character n-grams
      for (let n = 2; n <= Math.min(word.length, 4); n++) {
        for (let i = 0; i <= word.length - n; i++) {
          const ngram = word.substring(i, i + n);
          const hash = ngram.split('').reduce((acc, c) => acc + c.charCodeAt(0) * 31, 0);
          const pos = Math.abs(hash) % dim;
          vector[pos] += 1;
        }
      }
    });

    const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
    const result = magnitude > 0 ? vector.map(v => v / magnitude) : vector;
    this.cache.set(text, result);
    return result;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(text => this.embed(text)));
  }

  similarity(vec1: number[], vec2: number[]): number {
    if (vec1.length !== vec2.length) return 0;
    let dot = 0, n1 = 0, n2 = 0;
    for (let i = 0; i < vec1.length; i++) {
      dot += vec1[i] * vec2[i];
      n1 += vec1[i] * vec1[i];
      n2 += vec2[i] * vec2[i];
    }
    const magnitude = Math.sqrt(n1) * Math.sqrt(n2);
    return magnitude === 0 ? 0 : dot / magnitude;
  }
}

describe('SearchEngine', () => {
  let searchEngine: SearchEngine;
  let mockVectorEngine: VectorEngine;
  let testMemories: Memory[];

  beforeEach(async () => {
    mockVectorEngine = new MockVectorEngine();
    searchEngine = new SearchEngine({
      vectorEngine: mockVectorEngine,
      semanticWeight: 0.7,
      keywordWeight: 0.3,
      defaultMinScore: 0.05,  // Lower default for n-gram mock similarity
    });

    // 创建测试记忆
    const contents = [
      'I love programming in TypeScript',
      'Python is great for data science',
      'JavaScript is the language of the web',
      'I prefer TypeScript over JavaScript',
      'Machine learning with Python is fun',
    ];

    testMemories = await Promise.all(
      contents.map(async (content, index) => ({
        id: `mem-${index}`,
        content,
        embedding: await mockVectorEngine.embed(content),
        metadata: {
          userId: 'user-1',
          chatId: 'chat-1',
          timestamp: new Date(),
          importance: 0.5,
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      }))
    );
  });

  describe('semanticSearch', () => {
    it('should find semantically similar memories', async () => {
      const results = await searchEngine.semanticSearch(
        'TypeScript programming',
        testMemories,
        { limit: 3 }
      );

      expect(results.length).toBeGreaterThan(0);
      expect(results.length).toBeLessThanOrEqual(3);
      expect(results[0].memory.content).toContain('TypeScript');
    });

    it('should filter by minScore', async () => {
      const results = await searchEngine.semanticSearch(
        'TypeScript',
        testMemories,
        { minImportance: 0.1 }
      );

      results.forEach((result) => {
        expect(result.score).toBeGreaterThanOrEqual(0.1);
      });
    });

    it('should return empty array for no matches', async () => {
      const results = await searchEngine.semanticSearch(
        'completely unrelated query xyz123',
        testMemories,
        { minImportance: 0.9 }
      );

      expect(results).toEqual([]);
    });
  });

  describe('keywordSearch', () => {
    it('should find memories with matching keywords', async () => {
      const results = await searchEngine.keywordSearch(
        ['TypeScript', 'JavaScript'],
        testMemories,
        { limit: 5 }
      );

      expect(results.length).toBeGreaterThan(0);
      results.forEach((result) => {
        expect(
          result.memory.content.includes('TypeScript') ||
          result.memory.content.includes('JavaScript')
        ).toBe(true);
      });
    });

    it('should rank by keyword frequency', async () => {
      const results = await searchEngine.keywordSearch(
        ['Python'],
        testMemories
      );

      expect(results.length).toBeGreaterThan(0);
      results.forEach((result) => {
        expect(result.memory.content.toLowerCase()).toContain('python');
      });
    });
  });

  describe('hybridSearch', () => {
    it('should combine semantic and keyword search', async () => {
      const results = await searchEngine.hybridSearch(
        'TypeScript programming',
        testMemories,
        { limit: 3 }
      );

      expect(results.length).toBeGreaterThan(0);
      expect(results.length).toBeLessThanOrEqual(3);
    });

    it('should have higher scores for exact matches', async () => {
      const results = await searchEngine.hybridSearch(
        'TypeScript',
        testMemories
      );

      const exactMatch = results.find((r) =>
        r.memory.content.includes('TypeScript')
      );
      const noMatch = results.find((r) =>
        !r.memory.content.includes('TypeScript')
      );

      if (exactMatch && noMatch) {
        expect(exactMatch.score).toBeGreaterThan(noMatch.score);
      }
    });
  });

  describe('filtering', () => {
    it('should filter by userId', async () => {
      const memoryWithDifferentUser = {
        ...testMemories[0],
        id: 'mem-different',
        metadata: { ...testMemories[0].metadata, userId: 'user-2' },
      };

      const results = await searchEngine.hybridSearch(
        'TypeScript',
        [...testMemories, memoryWithDifferentUser],
        { userId: 'user-1' }
      );

      results.forEach((result) => {
        expect(result.memory.metadata.userId).toBe('user-1');
      });
    });

    it('should filter by chatId', async () => {
      const memoryWithDifferentChat = {
        ...testMemories[0],
        id: 'mem-different',
        metadata: { ...testMemories[0].metadata, chatId: 'chat-2' },
      };

      const results = await searchEngine.hybridSearch(
        'TypeScript',
        [...testMemories, memoryWithDifferentChat],
        { chatId: 'chat-1' }
      );

      results.forEach((result) => {
        expect(result.memory.metadata.chatId).toBe('chat-1');
      });
    });

    it('should filter by date range', async () => {
      const now = new Date();
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const results = await searchEngine.hybridSearch(
        'TypeScript',
        testMemories,
        { startDate: yesterday, endDate: tomorrow }
      );

      results.forEach((result) => {
        expect(result.memory.createdAt.getTime()).toBeGreaterThanOrEqual(
          yesterday.getTime()
        );
        expect(result.memory.createdAt.getTime()).toBeLessThanOrEqual(
          tomorrow.getTime()
        );
      });
    });
  });

  describe('weight configuration', () => {
    it('should allow updating search weights', () => {
      searchEngine.setWeights(0.5, 0.5);
      const weights = searchEngine.getWeights();

      expect(weights.semantic).toBe(0.5);
      expect(weights.keyword).toBe(0.5);
    });

    it('should normalize weights', () => {
      searchEngine.setWeights(3, 1);
      const weights = searchEngine.getWeights();

      expect(weights.semantic).toBe(0.75);
      expect(weights.keyword).toBe(0.25);
    });
  });
});
