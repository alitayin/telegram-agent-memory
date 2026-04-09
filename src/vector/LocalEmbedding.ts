/**
 * Local Embedding Implementation
 * 本地向量化模型实现（基于 TF-IDF 的简单实现）
 *
 * 注意：这是一个简化的本地实现，用于开发和测试环境。
 * 生产环境建议使用 OpenAI 或其他专业的嵌入模型。
 *
 * TODO: 可以集成更强大的本地模型，如：
 * - sentence-transformers (需要 Python 环境)
 * - transformers.js (纯 JavaScript 实现)
 * - onnxruntime-node (ONNX 模型)
 */

import { VectorEngine, cosineSimilarity } from './VectorEngine';

export interface LocalEmbeddingConfig {
  dimensions?: number;
  minWordFreq?: number;
  maxVocabSize?: number;
}

/**
 * 基于 TF-IDF 的简单本地嵌入实现
 * 适用于开发测试，不推荐生产使用
 */
export class LocalEmbedding implements VectorEngine {
  private dimensions: number;
  private vocabulary: Map<string, number>;
  private idf: Map<string, number>;
  private documentCount: number;
  private minWordFreq: number;
  private maxVocabSize: number;

  constructor(config: LocalEmbeddingConfig = {}) {
    this.dimensions = config.dimensions || 384;
    this.minWordFreq = config.minWordFreq || 1;
    this.maxVocabSize = config.maxVocabSize || 10000;
    this.vocabulary = new Map();
    this.idf = new Map();
    this.documentCount = 0;
  }

  /**
   * 将单个文本转换为向量
   */
  async embed(text: string): Promise<number[]> {
    const tokens = this.tokenize(text);
    return this.tokensToVector(tokens);
  }

  /**
   * 批量将文本转换为向量
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(text => this.embed(text)));
  }

  /**
   * 计算两个向量之间的余弦相似度
   */
  similarity(vec1: number[], vec2: number[]): number {
    return cosineSimilarity(vec1, vec2);
  }

  /**
   * 分词
   */
  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^\w\s\u4e00-\u9fa5]/g, ' ')
      .split(/\s+/)
      .filter(token => token.length > 0);
  }

  /**
   * 将词元转换为向量
   */
  private tokensToVector(tokens: string[]): number[] {
    const vector = new Array(this.dimensions).fill(0);

    if (tokens.length === 0) {
      return vector;
    }

    // 计算词频
    const termFreq = new Map<string, number>();
    for (const token of tokens) {
      termFreq.set(token, (termFreq.get(token) || 0) + 1);
    }

    // 使用简单的哈希函数将词映射到向量维度
    for (const [token, freq] of termFreq.entries()) {
      const hash = this.hashString(token);
      const index = Math.abs(hash) % this.dimensions;

      // TF-IDF 权重
      const tf = freq / tokens.length;
      const idf = this.idf.get(token) || 1.0;
      vector[index] += tf * idf;
    }

    // 归一化
    return this.normalize(vector);
  }

  /**
   * 简单的字符串哈希函数
   */
  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash;
  }

  /**
   * 向量归一化
   */
  private normalize(vector: number[]): number[] {
    const magnitude = Math.sqrt(
      vector.reduce((sum, val) => sum + val * val, 0)
    );

    if (magnitude === 0) {
      return vector;
    }

    return vector.map(val => val / magnitude);
  }

  /**
   * 训练 IDF（可选，用于提高质量）
   * 在实际使用前，可以用一批文档训练 IDF 权重
   */
  async train(documents: string[]): Promise<void> {
    this.documentCount = documents.length;
    const docFreq = new Map<string, number>();

    // 统计每个词在多少文档中出现
    for (const doc of documents) {
      const tokens = this.tokenize(doc);
      const uniqueTokens = new Set(tokens);

      for (const token of uniqueTokens) {
        docFreq.set(token, (docFreq.get(token) || 0) + 1);
      }
    }

    // 计算 IDF
    for (const [token, freq] of docFreq.entries()) {
      if (freq >= this.minWordFreq) {
        this.idf.set(token, Math.log(this.documentCount / freq));
      }
    }

    // 限制词汇表大小
    if (this.idf.size > this.maxVocabSize) {
      const sortedTokens = Array.from(this.idf.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, this.maxVocabSize);

      this.idf = new Map(sortedTokens);
    }
  }

  /**
   * 获取词汇表信息
   */
  getVocabularyInfo(): { size: number; documentCount: number } {
    return {
      size: this.idf.size,
      documentCount: this.documentCount,
    };
  }
}

/**
 * TODO: 集成更强大的本地模型
 *
 * 选项 1: transformers.js
 * - 纯 JavaScript 实现
 * - 支持多种预训练模型
 * - 无需 Python 环境
 *
 * 示例代码：
 * ```typescript
 * import { pipeline } from '@xenova/transformers';
 *
 * export class TransformersEmbedding implements VectorEngine {
 *   private extractor: any;
 *
 *   async initialize() {
 *     this.extractor = await pipeline(
 *       'feature-extraction',
 *       'Xenova/all-MiniLM-L6-v2'
 *     );
 *   }
 *
 *   async embed(text: string): Promise<number[]> {
 *     const output = await this.extractor(text, {
 *       pooling: 'mean',
 *       normalize: true,
 *     });
 *     return Array.from(output.data);
 *   }
 * }
 * ```
 *
 * 选项 2: ONNX Runtime
 * - 使用 ONNX 格式的模型
 * - 高性能推理
 * - 支持 CPU 和 GPU
 *
 * 选项 3: Python 子进程
 * - 调用 sentence-transformers
 * - 最高质量的嵌入
 * - 需要 Python 环境
 */
