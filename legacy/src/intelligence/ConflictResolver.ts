/**
 * Conflict Resolver - 冲突解决器
 *
 * 核心功能：
 * 1. 检测新记忆是否与现有记忆冲突
 * 2. 使用多种策略解决冲突
 * 3. 保留变更历史
 * 4. LLM 辅助判断复杂冲突
 */

import { Memory } from '../core/types';
import {
  Fact,
  Conflict,
  ConflictType,
  Resolution,
  ResolutionAction,
  ConflictResolverOptions,
  LLMProvider,
  ConflictDetectionResult,
  ChangeHistory
} from './types';
import { v4 as uuidv4 } from 'uuid';
import type { MemoryLogger } from './logger';
import { formatLoggerError } from './logger';

export class ConflictResolver {
  private llm?: LLMProvider;
  private defaultStrategy: ResolutionAction;
  private confidenceThreshold: number;
  private enableLLMJudgment: boolean;
  private changeHistory: ChangeHistory[] = [];
  private logger?: MemoryLogger;

  constructor(options: ConflictResolverOptions = {}) {
    this.llm = options.llm;
    this.defaultStrategy = options.defaultStrategy || 'REPLACE';
    this.confidenceThreshold = options.confidenceThreshold || 0.8;
    this.enableLLMJudgment = options.enableLLMJudgment ?? true;
    this.logger = options.logger;
  }

  /**
   * 检测新事实与现有记忆的冲突
   */
  async detectConflicts(
    newFact: Fact,
    existingMemories: Memory[]
  ): Promise<ConflictDetectionResult> {
    const conflicts: Conflict[] = [];

    for (const memory of existingMemories) {
      const conflict = await this.checkConflict(newFact, memory);
      if (conflict) {
        conflicts.push(conflict);
      }
    }

    return {
      hasConflict: conflicts.length > 0,
      conflicts,
      suggestions: conflicts.map(c => this.generateSuggestion(c))
    };
  }

  /**
   * 检查单个记忆是否与新事实冲突
   */
  private async checkConflict(
    newFact: Fact,
    memory: Memory
  ): Promise<Conflict | null> {
    // 1. 检查类别是否相同
    if (newFact.category && memory.metadata.category) {
      if (newFact.category !== memory.metadata.category) {
        return null; // 不同类别，不会冲突
      }
    }

    // 2. 检查直接冲突（地理位置、状态等）
    const directConflict = this.detectDirectConflict(newFact, memory);
    if (directConflict) {
      return directConflict;
    }

    // 3. 检查时间冲突
    const temporalConflict = this.detectTemporalConflict(newFact, memory);
    if (temporalConflict) {
      return temporalConflict;
    }

    // 4. 检查精度冲突
    const precisionConflict = this.detectPrecisionConflict(newFact, memory);
    if (precisionConflict) {
      return precisionConflict;
    }

    // 5. 使用 LLM 判断复杂冲突
    if (this.enableLLMJudgment && this.llm) {
      return await this.detectLLMConflict(newFact, memory);
    }

    return null;
  }

  /**
   * 检测直接冲突
   */
  private detectDirectConflict(newFact: Fact, memory: Memory): Conflict | null {
    // 地理位置冲突
    if (newFact.category === 'location' || memory.metadata.category === 'location') {
      const locationKeywords = ['在', '位于', 'in', 'at', 'located'];
      const hasLocationKeyword = locationKeywords.some(kw =>
        newFact.content.includes(kw) || memory.content.includes(kw)
      );

      if (hasLocationKeyword) {
        // 提取位置信息
        const newLocation = this.extractLocation(newFact.content);
        const oldLocation = this.extractLocation(memory.content);

        if (newLocation && oldLocation && newLocation !== oldLocation) {
          return {
            type: 'direct',
            newFact,
            existingMemory: memory,
            confidence: 0.9,
            reason: `地理位置冲突: "${oldLocation}" vs "${newLocation}"`
          };
        }
      }
    }

    // 偏好冲突（喜欢 vs 不喜欢）
    if (newFact.type === 'preference') {
      const isNegative = this.isNegativePreference(newFact.content);
      const memoryIsNegative = this.isNegativePreference(memory.content);

      if (isNegative !== memoryIsNegative) {
        // 检查是否针对同一事物
        const subject = this.extractPreferenceSubject(newFact.content);
        const memorySubject = this.extractPreferenceSubject(memory.content);

        if (subject && memorySubject && this.isSimilarSubject(subject, memorySubject)) {
          return {
            type: 'direct',
            newFact,
            existingMemory: memory,
            confidence: 0.85,
            reason: `偏好冲突: 对"${subject}"的态度相反`
          };
        }
      }
    }

    return null;
  }

  /**
   * 检测时间冲突
   */
  private detectTemporalConflict(newFact: Fact, memory: Memory): Conflict | null {
    // 检查是否是状态变化（工作、居住等）
    const stateChangeKeywords = ['工作', '就职', '居住', 'work', 'live', 'job'];
    const hasStateChange = stateChangeKeywords.some(kw =>
      newFact.content.includes(kw) || memory.content.includes(kw)
    );

    if (hasStateChange) {
      // 如果内容相似但不完全相同，可能是状态更新
      const similarity = this.calculateTextSimilarity(newFact.content, memory.content);
      if (similarity > 0.6 && similarity < 0.95) {
        return {
          type: 'temporal',
          newFact,
          existingMemory: memory,
          confidence: 0.75,
          reason: '状态可能已更新'
        };
      }
    }

    return null;
  }

  /**
   * 检测精度冲突
   */
  private detectPrecisionConflict(newFact: Fact, memory: Memory): Conflict | null {
    // 检查一个是否是另一个的更详细版本
    const newContent = newFact.content.toLowerCase();
    const oldContent = memory.content.toLowerCase();

    // 直接包含关系
    if (newContent.includes(oldContent) || oldContent.includes(newContent)) {
      const lengthDiff = Math.abs(newContent.length - oldContent.length);

      if (lengthDiff > 5) { // 长度差异显著
        return {
          type: 'precision',
          newFact,
          existingMemory: memory,
          confidence: 0.7,
          reason: '信息详细程度不同'
        };
      }
    }

    // 检查关键词重叠（用于处理 "喜欢披萨" vs "喜欢吃意大利香肠披萨" 这种情况）
    const newWords = this.extractKeywords(newContent);
    const oldWords = this.extractKeywords(oldContent);

    const commonWords = newWords.filter(w => oldWords.includes(w));
    const overlapRatio = commonWords.length / Math.min(newWords.length, oldWords.length);

    // 如果有高度重叠且长度差异显著，可能是精度冲突
    // 降低阈值到 0.3，因为中文分词会产生很多词组
    if (overlapRatio > 0.3 && Math.abs(newContent.length - oldContent.length) > 5) {
      return {
        type: 'precision',
        newFact,
        existingMemory: memory,
        confidence: 0.7,
        reason: '信息详细程度不同'
      };
    }

    return null;
  }

  /**
   * 使用 LLM 检测复杂冲突
   */
  private async detectLLMConflict(newFact: Fact, memory: Memory): Promise<Conflict | null> {
    if (!this.llm) return null;

    const prompt = `判断以下两条信息是否冲突：

信息1（现有）: ${memory.content}
信息2（新的）: ${newFact.content}

请以 JSON 格式回答：
{
  "hasConflict": true/false,
  "conflictType": "direct/temporal/precision/none",
  "confidence": 0-1,
  "reason": "冲突原因说明"
}`;

    try {
      const response = await this.llm.generate(prompt, {
        temperature: 0.1,
        responseFormat: 'json_object'
      });

      const result = JSON.parse(response);

      if (result.hasConflict && result.confidence > this.confidenceThreshold) {
        return {
          type: result.conflictType as ConflictType,
          newFact,
          existingMemory: memory,
          confidence: result.confidence,
          reason: result.reason
        };
      }
    } catch (error) {
      this.logger?.error?.('LLM conflict detection failed.', {
        error: formatLoggerError(error),
      });
    }

    return null;
  }

  /**
   * 解决冲突
   */
  async resolve(conflict: Conflict): Promise<Resolution> {
    // 1. 根据冲突类型选择策略
    let resolution: Resolution;

    switch (conflict.type) {
      case 'direct':
        resolution = this.resolveDirectConflict(conflict);
        break;

      case 'temporal':
        resolution = this.resolveTemporalConflict(conflict);
        break;

      case 'precision':
        resolution = this.resolvePrecisionConflict(conflict);
        break;

      default:
        resolution = this.resolveWithDefaultStrategy(conflict);
    }

    // 2. 记录变更历史
    if (resolution.action !== 'KEEP_OLD') {
      this.recordChange(conflict, resolution);
    }

    return resolution;
  }

  /**
   * 解决直接冲突
   */
  private resolveDirectConflict(conflict: Conflict): Resolution {
    // 直接冲突：默认使用最新信息
    const updatedMemory: Memory = {
      ...conflict.existingMemory,
      content: conflict.newFact.content,
      updatedAt: new Date(),
      metadata: {
        ...conflict.existingMemory.metadata,
        previousValue: conflict.existingMemory.content,
        changeReason: 'conflict_resolution',
        conflictType: conflict.type
      }
    };

    return {
      action: 'REPLACE',
      updatedMemory,
      reason: `${conflict.reason}，使用最新信息替换`,
      confidence: conflict.confidence
    };
  }

  /**
   * 解决时间冲突
   */
  private resolveTemporalConflict(conflict: Conflict): Resolution {
    // 时间冲突：保留最新的，标记时间
    const updatedMemory: Memory = {
      ...conflict.existingMemory,
      content: conflict.newFact.content,
      updatedAt: new Date(),
      metadata: {
        ...conflict.existingMemory.metadata,
        previousValue: conflict.existingMemory.content,
        changeReason: 'temporal_update',
        changeTimestamp: new Date().toISOString()
      }
    };

    return {
      action: 'REPLACE',
      updatedMemory,
      reason: '状态已更新，保留最新信息',
      confidence: conflict.confidence
    };
  }

  /**
   * 解决精度冲突
   */
  private resolvePrecisionConflict(conflict: Conflict): Resolution {
    // 精度冲突：保留更详细的版本
    const newIsMoreDetailed = conflict.newFact.content.length >
                              conflict.existingMemory.content.length;

    if (newIsMoreDetailed) {
      const updatedMemory: Memory = {
        ...conflict.existingMemory,
        content: conflict.newFact.content,
        updatedAt: new Date(),
        metadata: {
          ...conflict.existingMemory.metadata,
          previousValue: conflict.existingMemory.content,
          changeReason: 'precision_improvement'
        }
      };

      return {
        action: 'REPLACE',
        updatedMemory,
        reason: '使用更详细的信息',
        confidence: conflict.confidence
      };
    } else {
      return {
        action: 'KEEP_OLD',
        reason: '现有信息已足够详细',
        confidence: conflict.confidence
      };
    }
  }

  /**
   * 使用默认策略解决
   */
  private resolveWithDefaultStrategy(conflict: Conflict): Resolution {
    if (this.defaultStrategy === 'REPLACE') {
      return this.resolveDirectConflict(conflict);
    }

    return {
      action: this.defaultStrategy,
      reason: `使用默认策略: ${this.defaultStrategy}`,
      confidence: conflict.confidence
    };
  }

  /**
   * 记录变更历史
   */
  private recordChange(conflict: Conflict, resolution: Resolution): void {
    const history: ChangeHistory = {
      id: uuidv4(),
      memoryId: conflict.existingMemory.id,
      action: resolution.action,
      oldValue: conflict.existingMemory.content,
      newValue: conflict.newFact.content,
      reason: resolution.reason,
      timestamp: new Date(),
      metadata: {
        conflictType: conflict.type,
        confidence: conflict.confidence
      }
    };

    this.changeHistory.push(history);
  }

  /**
   * 获取变更历史
   */
  getHistory(memoryId?: string): ChangeHistory[] {
    if (memoryId) {
      return this.changeHistory.filter(h => h.memoryId === memoryId);
    }
    return [...this.changeHistory];
  }

  /**
   * 清除历史记录
   */
  clearHistory(): void {
    this.changeHistory = [];
  }

  // ========== 辅助方法 ==========

  private extractLocation(text: string): string | null {
    // 简单的位置提取（可以改进）
    const patterns = [
      /在([^\s，。,\.]{2,10})/,
      /位于([^\s，。,\.]{2,10})/,
      /at\s+([A-Za-z\s]{2,20})/i,
      /in\s+([A-Za-z\s]{2,20})/i
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        return match[1].trim();
      }
    }

    return null;
  }

  private isNegativePreference(text: string): boolean {
    const negativeKeywords = ['不喜欢', '讨厌', '不爱', 'dislike', 'hate', "don't like"];
    return negativeKeywords.some(kw => text.includes(kw));
  }

  private extractPreferenceSubject(text: string): string | null {
    // 提取偏好的对象
    const patterns = [
      /(?:喜欢|不喜欢|讨厌|爱)([^\s，。,\.]{1,20})/,
      /(?:like|dislike|love|hate)\s+([A-Za-z\s]{1,20})/i
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        return match[1].trim();
      }
    }

    return null;
  }

  private isSimilarSubject(subject1: string, subject2: string): boolean {
    // 简单的相似度判断
    const s1 = subject1.toLowerCase();
    const s2 = subject2.toLowerCase();
    return s1.includes(s2) || s2.includes(s1) || s1 === s2;
  }

  private calculateTextSimilarity(text1: string, text2: string): number {
    // 简单的 Jaccard 相似度
    const words1 = new Set(text1.toLowerCase().split(/\s+/));
    const words2 = new Set(text2.toLowerCase().split(/\s+/));

    const intersection = new Set(Array.from(words1).filter(w => words2.has(w)));
    const union = new Set([...Array.from(words1), ...Array.from(words2)]);

    return intersection.size / union.size;
  }

  private generateSuggestion(conflict: Conflict): string {
    switch (conflict.type) {
      case 'direct':
        return `建议替换: "${conflict.existingMemory.content}" → "${conflict.newFact.content}"`;
      case 'temporal':
        return `建议更新: 信息可能已过时`;
      case 'precision':
        return `建议使用更详细的版本`;
      default:
        return `检测到冲突，建议人工审核`;
    }
  }

  /**
   * 提取关键词（用于精度冲突检测）
   */
  private extractKeywords(text: string): string[] {
    // 移除常见的连接词和助词
    const stopWords = ['的', '了', '在', '是', '和', '与', '或', '吃', '喝', 'the', 'a', 'an', 'and', 'or', 'of'];

    // 简单分词（按字符或空格）
    let words: string[];
    if (/[\u4e00-\u9fa5]/.test(text)) {
      // 中文：提取2-3字的词组
      words = [];
      for (let i = 0; i < text.length - 1; i++) {
        words.push(text.substring(i, i + 2));
        if (i < text.length - 2) {
          words.push(text.substring(i, i + 3));
        }
      }
    } else {
      // 英文：按空格分词
      words = text.split(/\s+/);
    }

    return words.filter(w => w.length > 1 && !stopWords.includes(w));
  }
}
