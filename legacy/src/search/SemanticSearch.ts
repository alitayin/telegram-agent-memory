/**
 * Semantic Search - 语义搜索实现
 * 基于向量相似度进行搜索
 */

import { Memory, SearchResult } from '../core/types';
import { VectorEngine } from '../vector/VectorEngine';

export interface SemanticSearchOptions {
  limit?: number;
  minScore?: number;
  useCache?: boolean;
}

export class SemanticSearch {
  private vectorEngine: VectorEngine;
  private queryCache: Map<string, number[]>;
  private cacheMaxSize: number;

  constructor(vectorEngine: VectorEngine, cacheMaxSize: number = 100) {
    this.vectorEngine = vectorEngine;
    this.queryCache = new Map();
    this.cacheMaxSize = cacheMaxSize;
  }

  /**
   * 执行语义搜索
   */
  async search(
    query: string,
    memories: Memory[],
    options?: SemanticSearchOptions
  ): Promise<SearchResult[]> {
    const limit = options?.limit ?? 10;
    const minScore = options?.minScore ?? 0.5;
    const useCache = options?.useCache ?? true;

    // 获取查询向量
    const queryEmbedding = await this.getQueryEmbedding(query, useCache);

    // 过滤出有 embedding 的记忆
    const memoriesWithEmbedding = memories.filter((m) => m.embedding && m.embedding.length > 0);

    if (memoriesWithEmbedding.length === 0) {
      return [];
    }

    // 计算相似度
    const results: SearchResult[] = [];
    for (const memory of memoriesWithEmbedding) {
      const score = this.vectorEngine.similarity(queryEmbedding, memory.embedding!);

      if (score >= minScore) {
        results.push({
          memory,
          score,
          reason: `Semantic similarity: ${score.toFixed(3)}`,
        });
      }
    }

    // 按分数降序排序并限制结果数量
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }

  /**
   * 批量语义搜索
   */
  async searchBatch(
    queries: string[],
    memories: Memory[],
    options?: SemanticSearchOptions
  ): Promise<SearchResult[][]> {
    // 批量获取查询向量
    const queryEmbeddings = await this.vectorEngine.embedBatch(queries);

    // 过滤出有 embedding 的记忆
    const memoriesWithEmbedding = memories.filter((m) => m.embedding && m.embedding.length > 0);

    if (memoriesWithEmbedding.length === 0) {
      return queries.map(() => []);
    }

    const limit = options?.limit ?? 10;
    const minScore = options?.minScore ?? 0.5;

    // 为每个查询计算结果
    const allResults: SearchResult[][] = [];
    for (const queryEmbedding of queryEmbeddings) {
      const results: SearchResult[] = [];

      for (const memory of memoriesWithEmbedding) {
        const score = this.vectorEngine.similarity(queryEmbedding, memory.embedding!);

        if (score >= minScore) {
          results.push({
            memory,
            score,
            reason: `Semantic similarity: ${score.toFixed(3)}`,
          });
        }
      }

      // 排序并限制
      results.sort((a, b) => b.score - a.score);
      allResults.push(results.slice(0, limit));
    }

    return allResults;
  }

  /**
   * 查找最相似的记忆
   */
  async findMostSimilar(
    query: string,
    memories: Memory[],
    topK: number = 1
  ): Promise<SearchResult[]> {
    return this.search(query, memories, {
      limit: topK,
      minScore: 0, // 不设置最小分数，返回最相似的 topK 个
    });
  }

  /**
   * 查找相似记忆对（用于去重或聚类）
   */
  async findSimilarPairs(
    memories: Memory[],
    minScore: number = 0.9
  ): Promise<Array<{ memory1: Memory; memory2: Memory; score: number }>> {
    const memoriesWithEmbedding = memories.filter((m) => m.embedding && m.embedding.length > 0);
    const pairs: Array<{ memory1: Memory; memory2: Memory; score: number }> = [];

    // 两两比较
    for (let i = 0; i < memoriesWithEmbedding.length; i++) {
      for (let j = i + 1; j < memoriesWithEmbedding.length; j++) {
        const memory1 = memoriesWithEmbedding[i];
        const memory2 = memoriesWithEmbedding[j];

        const score = this.vectorEngine.similarity(memory1.embedding!, memory2.embedding!);

        if (score >= minScore) {
          pairs.push({ memory1, memory2, score });
        }
      }
    }

    // 按分数降序排序
    pairs.sort((a, b) => b.score - a.score);
    return pairs;
  }

  /**
   * 获取查询向量（带缓存）
   */
  private async getQueryEmbedding(query: string, useCache: boolean): Promise<number[]> {
    if (useCache && this.queryCache.has(query)) {
      return this.queryCache.get(query)!;
    }

    const embedding = await this.vectorEngine.embed(query);

    if (useCache) {
      // 如果缓存已满，删除最旧的条目
      if (this.queryCache.size >= this.cacheMaxSize) {
        const firstKey = this.queryCache.keys().next().value as string;
        this.queryCache.delete(firstKey);
      }
      this.queryCache.set(query, embedding);
    }

    return embedding;
  }

  /**
   * 清除查询缓存
   */
  clearCache(): void {
    this.queryCache.clear();
  }

  /**
   * 获取缓存统计
   */
  getCacheStats(): { size: number; maxSize: number } {
    return {
      size: this.queryCache.size,
      maxSize: this.cacheMaxSize,
    };
  }

  /**
   * 重新排序结果（考虑其他因素）
   */
  rerank(
    results: SearchResult[],
    options?: {
      recencyWeight?: number; // 时间新近度权重
      importanceWeight?: number; // 重要性权重
      accessWeight?: number; // 访问频率权重
    }
  ): SearchResult[] {
    const recencyWeight = options?.recencyWeight ?? 0.1;
    const importanceWeight = options?.importanceWeight ?? 0.1;
    const accessWeight = options?.accessWeight ?? 0.05;

    const now = Date.now();
    const maxAge = 365 * 24 * 60 * 60 * 1000; // 1 年

    return results.map((result) => {
      let adjustedScore = result.score;

      // 时间新近度加成
      if (recencyWeight > 0) {
        const age = now - result.memory.createdAt.getTime();
        const recencyScore = Math.max(0, 1 - age / maxAge);
        adjustedScore += recencyScore * recencyWeight;
      }

      // 重要性加成
      if (importanceWeight > 0 && result.memory.metadata.importance) {
        adjustedScore += result.memory.metadata.importance * importanceWeight;
      }

      // 访问频率加成
      if (accessWeight > 0 && result.memory.accessCount) {
        const accessScore = Math.min(1, result.memory.accessCount / 100);
        adjustedScore += accessScore * accessWeight;
      }

      return {
        ...result,
        score: Math.min(1, adjustedScore), // 确保分数不超过 1
      };
    }).sort((a, b) => b.score - a.score);
  }
}
