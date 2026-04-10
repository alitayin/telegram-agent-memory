/**
 * Deduplication Engine
 * 去重引擎：识别并合并重复或高度相似的记忆
 */

import { Memory } from '../core/types';
import { VectorEngine, cosineSimilarity } from '../vector/VectorEngine';
import { LLMProvider } from './types';
import crypto from 'crypto';
import type { MemoryLogger } from './logger';
import { formatLoggerError } from './logger';

/**
 * 去重类型
 */
export type DuplicateType = 'exact' | 'semantic' | 'partial';

/**
 * 重复记忆信息
 */
export interface Duplicate {
  memory: Memory;
  similarity: number;
  type: DuplicateType;
}

/**
 * 去重结果
 */
export interface DeduplicationResult {
  isDuplicate: boolean;
  duplicateId?: string;
  similarity?: number;
  type?: DuplicateType;
  duplicates?: Duplicate[];
}

/**
 * 合并策略
 */
export type MergeStrategy = 'keep_detailed' | 'keep_recent' | 'keep_important' | 'merge_metadata';

/**
 * 去重报告
 */
export interface DeduplicationReport {
  totalChecked: number;
  exactDuplicates: number;
  semanticDuplicates: number;
  partialDuplicates: number;
  merged: number;
  timeTaken: number;
  details: Array<{
    originalId: string;
    duplicateId: string;
    similarity: number;
    type: DuplicateType;
    action: 'merged' | 'skipped';
  }>;
}

/**
 * 去重模式
 */
export type DeduplicationMode = 'hash' | 'vector' | 'llm' | 'hybrid';

/**
 * LLM 去重判断结果
 */
export interface LLMDuplicateJudgment {
  is_duplicate: boolean;
  confidence: number;
  reason: string;
}

/**
 * 去重引擎配置
 */
export interface DeduplicationConfig {
  mode?: DeduplicationMode; // 去重模式，默认 'hybrid'
  threshold?: number; // 语义相似度阈值，默认 0.9
  exactMatchEnabled?: boolean; // 是否启用精确匹配，默认 true
  semanticMatchEnabled?: boolean; // 是否启用语义匹配，默认 true
  llmEnabled?: boolean; // 是否启用 LLM 去重，默认 false
  mergeStrategy?: MergeStrategy; // 合并策略，默认 'keep_detailed'
  batchSize?: number; // 批量处理大小，默认 100
  llmThreshold?: number; // LLM 判断置信度阈值，默认 0.9
  logger?: MemoryLogger;
}

/**
 * 去重引擎实现
 */
export class DeduplicationEngine {
  private mode: DeduplicationMode;
  private threshold: number;
  private exactMatchEnabled: boolean;
  private semanticMatchEnabled: boolean;
  private llmEnabled: boolean;
  private mergeStrategy: MergeStrategy;
  private batchSize: number;
  private llmThreshold: number;
  private vectorEngine?: VectorEngine;
  private llmProvider?: LLMProvider;
  private logger?: MemoryLogger;

  constructor(
    config: DeduplicationConfig = {},
    vectorEngine?: VectorEngine,
    llmProvider?: LLMProvider
  ) {
    this.mode = config.mode ?? 'hybrid';
    this.threshold = config.threshold ?? 0.9;
    this.exactMatchEnabled = config.exactMatchEnabled ?? true;
    this.semanticMatchEnabled = config.semanticMatchEnabled ?? true;
    this.llmEnabled = config.llmEnabled ?? false;
    this.mergeStrategy = config.mergeStrategy ?? 'keep_detailed';
    this.batchSize = config.batchSize ?? 100;
    this.llmThreshold = config.llmThreshold ?? 0.9;
    this.vectorEngine = vectorEngine;
    this.llmProvider = llmProvider;
    this.logger = config.logger;

    // 根据模式自动启用相应功能（如果用户没有显式设置）
    if (this.mode === 'hash') {
      this.exactMatchEnabled = config.exactMatchEnabled ?? true;
      this.semanticMatchEnabled = config.semanticMatchEnabled ?? false;
      this.llmEnabled = config.llmEnabled ?? false;
    } else if (this.mode === 'vector') {
      this.exactMatchEnabled = config.exactMatchEnabled ?? false;
      this.semanticMatchEnabled = config.semanticMatchEnabled ?? true;
      this.llmEnabled = config.llmEnabled ?? false;
    } else if (this.mode === 'llm') {
      this.exactMatchEnabled = config.exactMatchEnabled ?? false;
      this.semanticMatchEnabled = config.semanticMatchEnabled ?? false;
      this.llmEnabled = config.llmEnabled ?? true;
    } else if (this.mode === 'hybrid') {
      // 混合模式：全部启用（除非用户显式禁用）
      this.exactMatchEnabled = config.exactMatchEnabled ?? true;
      this.semanticMatchEnabled = config.semanticMatchEnabled ?? true;
      this.llmEnabled = config.llmEnabled ?? false;
    }

    if (this.semanticMatchEnabled && !vectorEngine) {
      this.logger?.warn?.('Semantic matching enabled without vectorEngine. Semantic deduplication will be skipped.');
    }

    if (this.llmEnabled && !llmProvider) {
      this.logger?.warn?.('LLM deduplication enabled without llm provider. LLM deduplication will be skipped.');
      this.llmEnabled = false;
    }
  }

  /**
   * 计算内容哈希（用于精确去重）
   */
  private computeHash(content: string): string {
    // 标准化：去除所有空格、转小写（对英文有效）
    // 这样可以忽略空格和大小写差异
    const normalized = content.replace(/\s+/g, '').toLowerCase();
    return crypto.createHash('md5').update(normalized, 'utf8').digest('hex');
  }

  /**
   * 使用 LLM 判断两个记忆是否重复
   */
  private async checkDuplicateWithLLM(
    memoryA: Memory,
    memoryB: Memory
  ): Promise<LLMDuplicateJudgment> {
    if (!this.llmProvider) {
      return {
        is_duplicate: false,
        confidence: 0,
        reason: 'LLM provider not available'
      };
    }

    const prompt = `判断以下两个记忆是否重复：

记忆 A：${memoryA.content}
记忆 B：${memoryB.content}

请分析：
1. 语义是否相同？
2. 信息量是否相同？
3. 是否表达同一个事实？

返回 JSON 格式：
{
  "is_duplicate": true/false,
  "confidence": 0.0-1.0,
  "reason": "判断原因说明"
}`;

    try {
      const response = await this.llmProvider.generate(prompt, {
        temperature: 0.1,
        maxTokens: 200,
        responseFormat: 'json_object'
      });

      const judgment = JSON.parse(response) as LLMDuplicateJudgment;
      return judgment;
    } catch (error) {
      this.logger?.error?.('LLM duplicate check failed.', {
        error: formatLoggerError(error),
      });
      return {
        is_duplicate: false,
        confidence: 0,
        reason: `LLM error: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * 查找单个记忆的重复项
   */
  async findDuplicates(
    newMemory: Memory,
    existingMemories: Memory[]
  ): Promise<DeduplicationResult> {
    const duplicates: Duplicate[] = [];

    // 混合策略：第 1 步 - 精确匹配（基于哈希，最快）
    if (this.exactMatchEnabled) {
      const newHash = this.computeHash(newMemory.content);

      for (const memory of existingMemories) {
        const existingHash = this.computeHash(memory.content);
        if (newHash === existingHash) {
          duplicates.push({
            memory,
            similarity: 1.0,
            type: 'exact'
          });
        }
      }
    }

    // 如果找到精确匹配，直接返回
    if (duplicates.length > 0) {
      const bestMatch = duplicates[0];
      return {
        isDuplicate: true,
        duplicateId: bestMatch.memory.id,
        similarity: bestMatch.similarity,
        type: bestMatch.type,
        duplicates
      };
    }

    // 混合策略：第 2 步 - 语义相似度匹配（基于向量，中等速度）
    if (this.semanticMatchEnabled && this.vectorEngine && newMemory.embedding) {
      for (const memory of existingMemories) {
        if (!memory.embedding) continue;

        const similarity = cosineSimilarity(newMemory.embedding, memory.embedding);

        if (similarity >= this.threshold) {
          duplicates.push({
            memory,
            similarity,
            type: 'semantic'
          });
        } else if (similarity >= this.threshold * 0.8) {
          // 部分相似（相似度在 0.72-0.9 之间）
          duplicates.push({
            memory,
            similarity,
            type: 'partial'
          });
        }
      }
    }

    // 按相似度排序
    duplicates.sort((a, b) => b.similarity - a.similarity);

    // 如果向量匹配找到高置信度重复，直接返回
    if (duplicates.length > 0 && duplicates[0].similarity >= this.threshold) {
      const bestMatch = duplicates[0];
      return {
        isDuplicate: true,
        duplicateId: bestMatch.memory.id,
        similarity: bestMatch.similarity,
        type: bestMatch.type,
        duplicates
      };
    }

    // 混合策略：第 3 步 - LLM 智能判断（最准确但最慢）
    if (this.llmEnabled && this.llmProvider) {
      const llmDuplicates: Duplicate[] = [];

      // 如果是纯 LLM 模式（没有向量结果），对所有记忆进行判断
      if (duplicates.length === 0) {
        for (const memory of existingMemories) {
          const judgment = await this.checkDuplicateWithLLM(newMemory, memory);

          if (judgment.is_duplicate && judgment.confidence >= this.llmThreshold) {
            llmDuplicates.push({
              memory,
              similarity: judgment.confidence,
              type: 'semantic'
            });
          }
        }
      } else {
        // 混合模式：只对部分相似的候选项使用 LLM
        const candidates = duplicates.filter(
          d => d.similarity >= this.threshold * 0.7 && d.similarity < this.threshold
        );

        for (const candidate of candidates) {
          const judgment = await this.checkDuplicateWithLLM(newMemory, candidate.memory);

          if (judgment.is_duplicate && judgment.confidence >= this.llmThreshold) {
            llmDuplicates.push({
              memory: candidate.memory,
              similarity: judgment.confidence,
              type: 'semantic'
            });
          }
        }
      }

      // 合并 LLM 判断结果
      if (llmDuplicates.length > 0) {
        duplicates.push(...llmDuplicates);
        duplicates.sort((a, b) => b.similarity - a.similarity);
      }
    }

    if (duplicates.length > 0) {
      const bestMatch = duplicates[0];
      return {
        isDuplicate: bestMatch.similarity >= this.threshold,
        duplicateId: bestMatch.memory.id,
        similarity: bestMatch.similarity,
        type: bestMatch.type,
        duplicates
      };
    }

    return {
      isDuplicate: false,
      duplicates: []
    };
  }

  /**
   * 批量查找重复项
   */
  async findDuplicatesBatch(
    newMemories: Memory[],
    existingMemories: Memory[]
  ): Promise<Map<string, DeduplicationResult>> {
    const results = new Map<string, DeduplicationResult>();

    // 分批处理
    for (let i = 0; i < newMemories.length; i += this.batchSize) {
      const batch = newMemories.slice(i, i + this.batchSize);

      for (const memory of batch) {
        const result = await this.findDuplicates(memory, existingMemories);
        results.set(memory.id, result);
      }
    }

    return results;
  }

  /**
   * 合并重复记忆
   */
  merge(duplicates: Duplicate[]): Memory {
    if (duplicates.length === 0) {
      throw new Error('No duplicates to merge');
    }

    if (duplicates.length === 1) {
      return duplicates[0].memory;
    }

    let baseMemory: Memory;

    switch (this.mergeStrategy) {
      case 'keep_detailed':
        // 保留内容最详细的（最长的）
        baseMemory = duplicates.reduce((prev, curr) =>
          curr.memory.content.length > prev.memory.content.length ? curr : prev
        ).memory;
        break;

      case 'keep_recent':
        // 保留最新的
        baseMemory = duplicates.reduce((prev, curr) =>
          curr.memory.updatedAt > prev.memory.updatedAt ? curr : prev
        ).memory;
        break;

      case 'keep_important':
        // 保留重要性最高的
        baseMemory = duplicates.reduce((prev, curr) => {
          const prevImportance = prev.memory.metadata.importance ?? 0;
          const currImportance = curr.memory.metadata.importance ?? 0;
          return currImportance > prevImportance ? curr : prev;
        }).memory;
        break;

      case 'merge_metadata':
      default:
        // 保留最详细的作为基础，合并元数据
        baseMemory = duplicates.reduce((prev, curr) =>
          curr.memory.content.length > prev.memory.content.length ? curr : prev
        ).memory;
        break;
    }

    // 合并元数据
    const mergedMetadata = this.mergeMetadata(duplicates.map(d => d.memory));

    // 合并访问统计
    const totalAccessCount = duplicates.reduce(
      (sum, d) => sum + (d.memory.accessCount ?? 0),
      0
    );

    // 收集所有标签
    const allTags = new Set<string>();
    duplicates.forEach(d => {
      if (d.memory.metadata.tags) {
        d.memory.metadata.tags.forEach(tag => allTags.add(tag));
      }
    });

    return {
      ...baseMemory,
      accessCount: totalAccessCount,
      metadata: {
        ...baseMemory.metadata,
        ...mergedMetadata,
        tags: Array.from(allTags),
        mergedFrom: duplicates.map(d => d.memory.id),
        mergedAt: new Date()
      }
    };
  }

  /**
   * 合并元数据
   */
  private mergeMetadata(memories: Memory[]): Record<string, any> {
    const merged: Record<string, any> = {};

    // 取最高的重要性
    const importances = memories
      .map(m => m.metadata.importance)
      .filter((i): i is number => i !== undefined);
    if (importances.length > 0) {
      merged.importance = Math.max(...importances);
    }

    // 保留最早的创建时间
    const createdDates = memories.map(m => m.createdAt);
    merged.originalCreatedAt = new Date(Math.min(...createdDates.map(d => d.getTime())));

    // 保留最新的更新时间
    const updatedDates = memories.map(m => m.updatedAt);
    merged.latestUpdatedAt = new Date(Math.max(...updatedDates.map(d => d.getTime())));

    // 合并来源信息
    const sources = memories.map(m => m.metadata.source).filter(Boolean);
    if (sources.length > 0) {
      merged.sources = Array.from(new Set(sources));
    }

    return merged;
  }

  /**
   * 执行批量去重并生成报告
   */
  async deduplicateBatch(
    memories: Memory[]
  ): Promise<DeduplicationReport> {
    const startTime = Date.now();
    const report: DeduplicationReport = {
      totalChecked: memories.length,
      exactDuplicates: 0,
      semanticDuplicates: 0,
      partialDuplicates: 0,
      merged: 0,
      timeTaken: 0,
      details: []
    };

    const processed = new Set<string>();
    const toMerge: Map<string, Duplicate[]> = new Map();

    // 查找所有重复项
    for (let i = 0; i < memories.length; i++) {
      if (processed.has(memories[i].id)) continue;

      const remaining = memories.slice(i + 1);
      const result = await this.findDuplicates(memories[i], remaining);

      if (result.isDuplicate && result.duplicates && result.duplicates.length > 0) {
        // 统计重复类型
        result.duplicates.forEach(dup => {
          if (dup.type === 'exact') report.exactDuplicates++;
          else if (dup.type === 'semantic') report.semanticDuplicates++;
          else if (dup.type === 'partial') report.partialDuplicates++;
        });

        // 记录需要合并的项
        const duplicatesToMerge = result.duplicates.filter(d => d.similarity >= this.threshold);
        if (duplicatesToMerge.length > 0) {
          toMerge.set(memories[i].id, [
            { memory: memories[i], similarity: 1.0, type: 'exact' },
            ...duplicatesToMerge
          ]);

          // 标记为已处理
          duplicatesToMerge.forEach(dup => processed.add(dup.memory.id));
        }

        // 记录详情
        result.duplicates.forEach(dup => {
          report.details.push({
            originalId: memories[i].id,
            duplicateId: dup.memory.id,
            similarity: dup.similarity,
            type: dup.type,
            action: dup.similarity >= this.threshold ? 'merged' : 'skipped'
          });
        });
      }

      processed.add(memories[i].id);
    }

    report.merged = toMerge.size;
    report.timeTaken = Date.now() - startTime;

    return report;
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<DeduplicationConfig>): void {
    if (config.mode !== undefined) {
      this.mode = config.mode;
    }
    if (config.threshold !== undefined) {
      this.threshold = config.threshold;
    }
    if (config.exactMatchEnabled !== undefined) {
      this.exactMatchEnabled = config.exactMatchEnabled;
    }
    if (config.semanticMatchEnabled !== undefined) {
      this.semanticMatchEnabled = config.semanticMatchEnabled;
    }
    if (config.llmEnabled !== undefined) {
      this.llmEnabled = config.llmEnabled;
    }
    if (config.mergeStrategy !== undefined) {
      this.mergeStrategy = config.mergeStrategy;
    }
    if (config.batchSize !== undefined) {
      this.batchSize = config.batchSize;
    }
    if (config.llmThreshold !== undefined) {
      this.llmThreshold = config.llmThreshold;
    }
  }

  /**
   * 获取当前配置
   */
  getConfig(): DeduplicationConfig {
    return {
      mode: this.mode,
      threshold: this.threshold,
      exactMatchEnabled: this.exactMatchEnabled,
      semanticMatchEnabled: this.semanticMatchEnabled,
      llmEnabled: this.llmEnabled,
      mergeStrategy: this.mergeStrategy,
      batchSize: this.batchSize,
      llmThreshold: this.llmThreshold,
      logger: this.logger,
    };
  }
}
