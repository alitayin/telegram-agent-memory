/**
 * Search Engine - 主搜索引擎类
 * 整合语义搜索、关键词搜索和混合搜索策略
 */

import { Memory, SearchOptions, SearchResult } from '../core/types';
import { VectorEngine } from '../vector/VectorEngine';
import { SemanticSearch } from './SemanticSearch';
import { KeywordSearch } from './KeywordSearch';

export interface SearchEngineConfig {
  vectorEngine: VectorEngine;
  semanticWeight?: number; // 语义搜索权重 (0-1)
  keywordWeight?: number; // 关键词搜索权重 (0-1)
  defaultMinScore?: number; // 默认最小分数阈值
  defaultLimit?: number; // 默认返回结果数量
}

export class SearchEngine {
  private semanticSearchEngine: SemanticSearch;
  private keywordSearchEngine: KeywordSearch;
  private semanticWeight: number;
  private keywordWeight: number;
  private defaultMinScore: number;
  private defaultLimit: number;

  constructor(config: SearchEngineConfig) {
    this.semanticSearchEngine = new SemanticSearch(config.vectorEngine);
    this.keywordSearchEngine = new KeywordSearch();
    this.semanticWeight = config.semanticWeight ?? 0.7;
    this.keywordWeight = config.keywordWeight ?? 0.3;
    this.defaultMinScore = config.defaultMinScore ?? 0.5;
    this.defaultLimit = config.defaultLimit ?? 10;

    // 确保权重总和为 1
    const totalWeight = this.semanticWeight + this.keywordWeight;
    if (totalWeight > 0) {
      this.semanticWeight /= totalWeight;
      this.keywordWeight /= totalWeight;
    }
  }

  /**
   * 语义搜索 - 基于向量相似度
   */
  async semanticSearch(
    query: string,
    memories: Memory[],
    options?: SearchOptions
  ): Promise<SearchResult[]> {
    const limit = options?.limit ?? this.defaultLimit;
    const minScore = options?.minImportance ?? this.defaultMinScore;

    // 过滤记忆
    const filteredMemories = this.filterMemories(memories, options);

    // 执行语义搜索
    const results = await this.semanticSearchEngine.search(query, filteredMemories, {
      limit,
      minScore,
    });

    return results;
  }

  /**
   * 关键词搜索 - 基于文本匹配
   */
  async keywordSearch(
    keywords: string[],
    memories: Memory[],
    options?: SearchOptions
  ): Promise<SearchResult[]> {
    const limit = options?.limit ?? this.defaultLimit;
    const minScore = options?.minImportance ?? this.defaultMinScore;

    // 过滤记忆
    const filteredMemories = this.filterMemories(memories, options);

    // 执行关键词搜索
    const results = this.keywordSearchEngine.search(keywords, filteredMemories, {
      limit,
      minScore,
    });

    return results;
  }

  /**
   * 混合搜索 - 结合语义搜索和关键词搜索
   */
  async hybridSearch(
    query: string,
    memories: Memory[],
    options?: SearchOptions
  ): Promise<SearchResult[]> {
    const limit = options?.limit ?? this.defaultLimit;
    const minScore = options?.minImportance ?? this.defaultMinScore;

    // 过滤记忆
    const filteredMemories = this.filterMemories(memories, options);

    // 提取关键词
    const keywords = this.extractKeywords(query);

    // 并行执行语义搜索和关键词搜索
    const [semanticResults, keywordResults] = await Promise.all([
      this.semanticSearchEngine.search(query, filteredMemories, {
        limit: limit * 2, // 获取更多结果用于融合
        minScore: 0, // 不在这里过滤，稍后统一过滤
      }),
      Promise.resolve(
        this.keywordSearchEngine.search(keywords, filteredMemories, {
          limit: limit * 2,
          minScore: 0,
        })
      ),
    ]);

    // 融合结果
    const mergedResults = this.mergeResults(
      semanticResults,
      keywordResults,
      this.semanticWeight,
      this.keywordWeight
    );

    // 过滤和排序
    const filteredResults = mergedResults
      .filter((result) => result.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return filteredResults;
  }

  /**
   * 过滤记忆
   */
  private filterMemories(memories: Memory[], options?: SearchOptions): Memory[] {
    let filtered = memories;

    // 按用户 ID 过滤
    if (options?.userId) {
      filtered = filtered.filter((m) => m.metadata.userId === options.userId);
    }

    // 按聊天 ID 过滤
    if (options?.chatId) {
      filtered = filtered.filter((m) => m.metadata.chatId === options.chatId);
    }

    // 按标签过滤
    if (options?.tags && options.tags.length > 0) {
      filtered = filtered.filter((m) =>
        options.tags!.some((tag) => m.metadata.tags?.includes(tag))
      );
    }

    // 按分类过滤
    if (options?.category) {
      filtered = filtered.filter((m) => m.metadata.category === options.category);
    }

    // 按日期范围过滤
    if (options?.startDate) {
      filtered = filtered.filter((m) => m.createdAt >= options.startDate!);
    }
    if (options?.endDate) {
      filtered = filtered.filter((m) => m.createdAt <= options.endDate!);
    }

    // 按重要性过滤
    if (options?.minImportance !== undefined) {
      filtered = filtered.filter(
        (m) => (m.metadata.importance ?? 0) >= options.minImportance!
      );
    }

    return filtered;
  }

  /**
   * 提取关键词（简单实现）
   */
  private extractKeywords(query: string): string[] {
    // 移除标点符号，转小写，分词
    const words = query
      .toLowerCase()
      .replace(/[^\w\s\u4e00-\u9fa5]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 1); // 过滤单字符

    // 去重
    return Array.from(new Set(words));
  }

  /**
   * 融合语义搜索和关键词搜索结果
   */
  private mergeResults(
    semanticResults: SearchResult[],
    keywordResults: SearchResult[],
    semanticWeight: number,
    keywordWeight: number
  ): SearchResult[] {
    const resultMap = new Map<string, SearchResult>();

    // 添加语义搜索结果
    for (const result of semanticResults) {
      resultMap.set(result.memory.id, {
        memory: result.memory,
        score: result.score * semanticWeight,
        reason: 'semantic',
      });
    }

    // 融合关键词搜索结果
    for (const result of keywordResults) {
      const existing = resultMap.get(result.memory.id);
      if (existing) {
        // 已存在，合并分数
        existing.score += result.score * keywordWeight;
        existing.reason = 'hybrid';
      } else {
        // 新结果
        resultMap.set(result.memory.id, {
          memory: result.memory,
          score: result.score * keywordWeight,
          reason: 'keyword',
        });
      }
    }

    return Array.from(resultMap.values());
  }

  /**
   * 更新搜索权重
   */
  setWeights(semanticWeight: number, keywordWeight: number): void {
    const totalWeight = semanticWeight + keywordWeight;
    if (totalWeight > 0) {
      this.semanticWeight = semanticWeight / totalWeight;
      this.keywordWeight = keywordWeight / totalWeight;
    }
  }

  /**
   * 获取当前权重配置
   */
  getWeights(): { semantic: number; keyword: number } {
    return {
      semantic: this.semanticWeight,
      keyword: this.keywordWeight,
    };
  }
}
