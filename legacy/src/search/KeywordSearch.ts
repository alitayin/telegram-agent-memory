/**
 * Keyword Search - 关键词搜索实现
 * 基于文本匹配和 TF-IDF 评分
 */

import { Memory, SearchResult } from '../core/types';

export interface KeywordSearchOptions {
  limit?: number;
  minScore?: number;
  caseSensitive?: boolean;
  exactMatch?: boolean;
  useTfIdf?: boolean;
}

export class KeywordSearch {
  private idfCache: Map<string, number>;
  private documentCount: number;

  constructor() {
    this.idfCache = new Map();
    this.documentCount = 0;
  }

  /**
   * 执行关键词搜索
   */
  search(
    keywords: string[],
    memories: Memory[],
    options?: KeywordSearchOptions
  ): SearchResult[] {
    const limit = options?.limit ?? 10;
    const minScore = options?.minScore ?? 0.1;
    const caseSensitive = options?.caseSensitive ?? false;
    const exactMatch = options?.exactMatch ?? false;
    const useTfIdf = options?.useTfIdf ?? true;

    if (keywords.length === 0 || memories.length === 0) {
      return [];
    }

    // 预处理关键词
    const processedKeywords = keywords.map((kw) =>
      caseSensitive ? kw : kw.toLowerCase()
    );

    // 如果使用 TF-IDF，先构建 IDF
    if (useTfIdf) {
      this.buildIdf(memories, caseSensitive);
    }

    // 计算每个记忆的分数
    const results: SearchResult[] = [];
    for (const memory of memories) {
      const score = useTfIdf
        ? this.calculateTfIdfScore(memory, processedKeywords, caseSensitive)
        : this.calculateSimpleScore(memory, processedKeywords, caseSensitive, exactMatch);

      if (score >= minScore) {
        results.push({
          memory,
          score,
          reason: `Keyword match: ${score.toFixed(3)}`,
        });
      }
    }

    // 按分数降序排序并限制结果数量
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }

  /**
   * 简单评分：基于关键词出现次数
   */
  private calculateSimpleScore(
    memory: Memory,
    keywords: string[],
    caseSensitive: boolean,
    exactMatch: boolean
  ): number {
    const content = caseSensitive ? memory.content : memory.content.toLowerCase();
    const words = this.tokenize(content);

    let matchCount = 0;
    let totalKeywords = keywords.length;

    for (const keyword of keywords) {
      if (exactMatch) {
        // 精确匹配
        if (words.includes(keyword)) {
          matchCount++;
        }
      } else {
        // 部分匹配
        const found = words.some((word) => word.includes(keyword) || keyword.includes(word));
        if (found) {
          matchCount++;
        }
      }
    }

    // 归一化分数 (0-1)
    return totalKeywords > 0 ? matchCount / totalKeywords : 0;
  }

  /**
   * TF-IDF 评分
   */
  private calculateTfIdfScore(
    memory: Memory,
    keywords: string[],
    caseSensitive: boolean
  ): number {
    const content = caseSensitive ? memory.content : memory.content.toLowerCase();
    const words = this.tokenize(content);
    const wordCount = words.length;

    if (wordCount === 0) {
      return 0;
    }

    // 计算词频 (TF)
    const termFrequency = new Map<string, number>();
    for (const word of words) {
      termFrequency.set(word, (termFrequency.get(word) || 0) + 1);
    }

    // 计算 TF-IDF 分数
    let totalScore = 0;
    let matchedKeywords = 0;

    for (const keyword of keywords) {
      const tf = (termFrequency.get(keyword) || 0) / wordCount;
      const idf = this.idfCache.get(keyword) || 0;
      const tfIdf = tf * idf;

      if (tfIdf > 0) {
        totalScore += tfIdf;
        matchedKeywords++;
      }
    }

    // 归一化：考虑匹配的关键词数量
    if (matchedKeywords === 0) {
      return 0;
    }

    // 返回平均 TF-IDF 分数，并归一化到 0-1
    const avgScore = totalScore / keywords.length;
    return Math.min(1, avgScore);
  }

  /**
   * 构建 IDF (Inverse Document Frequency)
   */
  private buildIdf(memories: Memory[], caseSensitive: boolean): void {
    this.idfCache.clear();
    this.documentCount = memories.length;

    if (this.documentCount === 0) {
      return;
    }

    // 统计每个词在多少文档中出现
    const documentFrequency = new Map<string, number>();

    for (const memory of memories) {
      const content = caseSensitive ? memory.content : memory.content.toLowerCase();
      const words = new Set(this.tokenize(content)); // 使用 Set 去重

      for (const word of words) {
        documentFrequency.set(word, (documentFrequency.get(word) || 0) + 1);
      }
    }

    // 计算 IDF
    for (const [word, df] of documentFrequency.entries()) {
      const idf = Math.log((this.documentCount + 1) / (df + 1)) + 1;
      this.idfCache.set(word, idf);
    }
  }

  /**
   * 分词
   */
  private tokenize(text: string): string[] {
    // 移除标点符号，分词
    return text
      .replace(/[^\w\s\u4e00-\u9fa5]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 0);
  }

  /**
   * 高亮关键词
   */
  highlightKeywords(
    text: string,
    keywords: string[],
    options?: {
      caseSensitive?: boolean;
      highlightTag?: string;
    }
  ): string {
    const caseSensitive = options?.caseSensitive ?? false;
    const highlightTag = options?.highlightTag ?? 'mark';

    let result = text;
    const processedKeywords = keywords.map((kw) =>
      caseSensitive ? kw : kw.toLowerCase()
    );

    for (const keyword of processedKeywords) {
      const regex = new RegExp(
        `(${this.escapeRegex(keyword)})`,
        caseSensitive ? 'g' : 'gi'
      );
      result = result.replace(regex, `<${highlightTag}>$1</${highlightTag}>`);
    }

    return result;
  }

  /**
   * 转义正则表达式特殊字符
   */
  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * 提取文本摘要（包含关键词的上下文）
   */
  extractSnippet(
    text: string,
    keywords: string[],
    options?: {
      maxLength?: number;
      contextWords?: number;
      caseSensitive?: boolean;
    }
  ): string {
    const maxLength = options?.maxLength ?? 200;
    const contextWords = options?.contextWords ?? 10;
    const caseSensitive = options?.caseSensitive ?? false;

    const words = this.tokenize(text);
    const processedKeywords = keywords.map((kw) =>
      caseSensitive ? kw : kw.toLowerCase()
    );

    // 找到第一个关键词的位置
    let keywordIndex = -1;
    for (let i = 0; i < words.length; i++) {
      const word = caseSensitive ? words[i] : words[i].toLowerCase();
      if (processedKeywords.some((kw) => word.includes(kw) || kw.includes(word))) {
        keywordIndex = i;
        break;
      }
    }

    if (keywordIndex === -1) {
      // 没有找到关键词，返回开头
      return words.slice(0, contextWords * 2).join(' ') + '...';
    }

    // 提取上下文
    const start = Math.max(0, keywordIndex - contextWords);
    const end = Math.min(words.length, keywordIndex + contextWords + 1);
    let snippet = words.slice(start, end).join(' ');

    // 添加省略号
    if (start > 0) {
      snippet = '...' + snippet;
    }
    if (end < words.length) {
      snippet = snippet + '...';
    }

    // 限制长度
    if (snippet.length > maxLength) {
      snippet = snippet.substring(0, maxLength) + '...';
    }

    return snippet;
  }

  /**
   * 多字段搜索
   */
  searchMultiField(
    keywords: string[],
    memories: Memory[],
    fields: Array<keyof Memory | string>,
    options?: KeywordSearchOptions
  ): SearchResult[] {
    const limit = options?.limit ?? 10;
    const minScore = options?.minScore ?? 0.1;
    const caseSensitive = options?.caseSensitive ?? false;

    const results: SearchResult[] = [];

    for (const memory of memories) {
      let totalScore = 0;
      let fieldCount = 0;

      for (const field of fields) {
        let fieldValue = '';

        if (field === 'content') {
          fieldValue = memory.content;
        } else if (field === 'tags' && memory.metadata.tags) {
          fieldValue = memory.metadata.tags.join(' ');
        } else if (field === 'category' && memory.metadata.category) {
          fieldValue = memory.metadata.category;
        }

        if (fieldValue) {
          const fieldScore = this.calculateSimpleScore(
            { ...memory, content: fieldValue },
            keywords.map((kw) => (caseSensitive ? kw : kw.toLowerCase())),
            caseSensitive,
            false
          );
          totalScore += fieldScore;
          fieldCount++;
        }
      }

      const avgScore = fieldCount > 0 ? totalScore / fieldCount : 0;

      if (avgScore >= minScore) {
        results.push({
          memory,
          score: avgScore,
          reason: `Multi-field match: ${avgScore.toFixed(3)}`,
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }

  /**
   * 清除 IDF 缓存
   */
  clearCache(): void {
    this.idfCache.clear();
    this.documentCount = 0;
  }
}
