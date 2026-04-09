/**
 * Semantic Search Tests
 */

import { SemanticSearch } from '../src/search/SemanticSearch';
import { VectorEngine } from '../src/vector/VectorEngine';
import { Memory } from '../src/core/types';

// Mock VectorEngine
class MockVectorEngine implements VectorEngine {
  async embed(text: string): Promise<number[]> {
    const vector = new Array(128).fill(0);
    for (let i = 0; i < text.length && i < 128; i++) {
      vector[i] = text.charCodeAt(i) / 255;
    }
    return vector;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map((text) => this.embed(text)));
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

describe('SemanticSearch', () => {
  let semanticSearch: SemanticSearch;
  let mockVectorEngine: VectorEngine;
  let testMemories: Memory[];

  beforeEach(async () => {
    mockVectorEngine = new MockVectorEngine();
    semanticSearch = new SemanticSearch(mockVectorEngine);

    const contents = [
      'The quick brown fox jumps over the lazy dog',
      'A fast brown fox leaps over a sleepy dog',
      'Python programming is fun and powerful',
      'I enjoy coding in Python',
      'The weather is nice today',
    ];

    testMemories = await Promise.all(
      contents.map(async (content, index) => ({
        id: `mem-${index}`,
        content,
        embedding: await mockVectorEngine.embed(content),
        metadata: {
          userId: 'user-1',
          chatId: 'chat-1',
          timestamp: new Date(Date.now() - index * 1000),
          importance: 0.5 + index * 0.1,
        },
        createdAt: new Date(Date.now() - index * 1000),
        updatedAt: new Date(Date.now() - index * 1000),
        accessCount: index * 10,
      }))
    );
  });

  describe('search', () => {
    it('should find similar memories', async () => {
      const results = await semanticSearch.search(
        'brown fox jumping',
        testMemories,
        { limit: 2, minScore: 0.3 }
      );

      expect(results.length).toBeGreaterThan(0);
      expect(results.length).toBeLessThanOrEqual(2);
    });

    it('should return results sorted by score', async () => {
      const results = await semanticSearch.search(
        'Python coding',
        testMemories,
        { limit: 5, minScore: 0 }
      );

      for (let i = 1; i < results.length; i++) {
        expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
      }
    });

    it('should filter by minScore', async () => {
      const results = await semanticSearch.search(
        'fox',
        testMemories,
        { minScore: 0.7 }
      );

      results.forEach((result) => {
        expect(result.score).toBeGreaterThanOrEqual(0.7);
      });
    });

    it('should handle empty memories', async () => {
      const results = await semanticSearch.search('test', [], { limit: 5 });
      expect(results).toEqual([]);
    });

    it('should skip memories without embeddings', async () => {
      const memoriesWithoutEmbedding = [
        { ...testMemories[0], embedding: undefined },
        testMemories[1],
      ];

      const results = await semanticSearch.search(
        'fox',
        memoriesWithoutEmbedding,
        { limit: 5 }
      );

      results.forEach((result) => {
        expect(result.memory.embedding).toBeDefined();
      });
    });
  });

  describe('searchBatch', () => {
    it('should handle multiple queries', async () => {
      const queries = ['brown fox', 'Python programming'];
      const results = await semanticSearch.searchBatch(
        queries,
        testMemories,
        { limit: 2 }
      );

      expect(results.length).toBe(2);
      expect(results[0].length).toBeLessThanOrEqual(2);
      expect(results[1].length).toBeLessThanOrEqual(2);
    });
  });

  describe('findMostSimilar', () => {
    it('should find top K most similar memories', async () => {
      const results = await semanticSearch.findMostSimilar(
        'fox jumping',
        testMemories,
        3
      );

      expect(results.length).toBeLessThanOrEqual(3);
      if (results.length > 1) {
        expect(results[0].score).toBeGreaterThanOrEqual(results[1].score);
      }
    });
  });

  describe('findSimilarPairs', () => {
    it('should find similar memory pairs', async () => {
      const pairs = await semanticSearch.findSimilarPairs(testMemories, 0.5);

      pairs.forEach((pair) => {
        expect(pair.score).toBeGreaterThanOrEqual(0.5);
        expect(pair.memory1.id).not.toBe(pair.memory2.id);
      });
    });

    it('should return pairs sorted by score', async () => {
      const pairs = await semanticSearch.findSimilarPairs(testMemories, 0.3);

      for (let i = 1; i < pairs.length; i++) {
        expect(pairs[i - 1].score).toBeGreaterThanOrEqual(pairs[i].score);
      }
    });
  });

  describe('cache', () => {
    it('should cache query embeddings', async () => {
      const query = 'test query';

      await semanticSearch.search(query, testMemories, { useCache: true });
      const stats1 = semanticSearch.getCacheStats();

      await semanticSearch.search(query, testMemories, { useCache: true });
      const stats2 = semanticSearch.getCacheStats();

      expect(stats1.size).toBe(1);
      expect(stats2.size).toBe(1);
    });

    it('should respect cache size limit', async () => {
      const smallCacheSearch = new SemanticSearch(mockVectorEngine, 2);

      await smallCacheSearch.search('query1', testMemories, { useCache: true });
      await smallCacheSearch.search('query2', testMemories, { useCache: true });
      await smallCacheSearch.search('query3', testMemories, { useCache: true });

      const stats = smallCacheSearch.getCacheStats();
      expect(stats.size).toBeLessThanOrEqual(2);
    });

    it('should clear cache', async () => {
      await semanticSearch.search('test', testMemories, { useCache: true });
      expect(semanticSearch.getCacheStats().size).toBeGreaterThan(0);

      semanticSearch.clearCache();
      expect(semanticSearch.getCacheStats().size).toBe(0);
    });
  });

  describe('rerank', () => {
    it('should adjust scores based on recency', async () => {
      const results = await semanticSearch.search(
        'test',
        testMemories,
        { limit: 5, minScore: 0 }
      );

      const reranked = semanticSearch.rerank(results, {
        recencyWeight: 0.5,
      });

      expect(reranked.length).toBe(results.length);
    });

    it('should adjust scores based on importance', async () => {
      const results = await semanticSearch.search(
        'test',
        testMemories,
        { limit: 5, minScore: 0 }
      );

      const reranked = semanticSearch.rerank(results, {
        importanceWeight: 0.5,
      });

      expect(reranked.length).toBe(results.length);
    });

    it('should adjust scores based on access count', async () => {
      const results = await semanticSearch.search(
        'test',
        testMemories,
        { limit: 5, minScore: 0 }
      );

      const reranked = semanticSearch.rerank(results, {
        accessWeight: 0.5,
      });

      expect(reranked.length).toBe(results.length);
    });

    it('should keep scores within 0-1 range', async () => {
      const results = await semanticSearch.search(
        'test',
        testMemories,
        { limit: 5, minScore: 0 }
      );

      const reranked = semanticSearch.rerank(results, {
        recencyWeight: 1,
        importanceWeight: 1,
        accessWeight: 1,
      });

      reranked.forEach((result) => {
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.score).toBeLessThanOrEqual(1);
      });
    });
  });
});
