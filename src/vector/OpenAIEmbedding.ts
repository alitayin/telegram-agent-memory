/**
 * OpenAI Embedding Implementation
 * 使用 OpenAI Embeddings API 实现向量化引擎
 */

import { VectorEngine, cosineSimilarity } from './VectorEngine';

export interface OpenAIEmbeddingConfig {
  apiKey: string;
  model?: string;
  batchSize?: number;
  maxRetries?: number;
  retryDelay?: number;
  baseURL?: string;
}

export class OpenAIEmbedding implements VectorEngine {
  private apiKey: string;
  private model: string;
  private batchSize: number;
  private maxRetries: number;
  private retryDelay: number;
  private baseURL: string;

  constructor(config: OpenAIEmbeddingConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model || 'text-embedding-3-small';
    this.batchSize = config.batchSize || 100;
    this.maxRetries = config.maxRetries || 3;
    this.retryDelay = config.retryDelay || 1000;
    this.baseURL = config.baseURL || 'https://api.openai.com/v1';
  }

  /**
   * 将单个文本转换为向量
   */
  async embed(text: string): Promise<number[]> {
    const result = await this.embedBatch([text]);
    return result[0];
  }

  /**
   * 批量将文本转换为向量
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    // 如果文本数量超过批量大小，分批处理
    if (texts.length > this.batchSize) {
      const results: number[][] = [];
      for (let i = 0; i < texts.length; i += this.batchSize) {
        const batch = texts.slice(i, i + this.batchSize);
        const batchResults = await this.embedBatchInternal(batch);
        results.push(...batchResults);
      }
      return results;
    }

    return this.embedBatchInternal(texts);
  }

  /**
   * 内部批量处理方法（带重试机制）
   */
  private async embedBatchInternal(texts: string[]): Promise<number[][]> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const response = await fetch(`${this.baseURL}/embeddings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: this.model,
            input: texts,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(
            `OpenAI API error: ${response.status} ${response.statusText} - ${JSON.stringify(errorData)}`
          );
        }

        const data = await response.json();

        // 验证响应格式
        if (!data.data || !Array.isArray(data.data)) {
          throw new Error('Invalid response format from OpenAI API');
        }

        // 按索引排序并提取嵌入向量
        const embeddings = data.data
          .sort((a: any, b: any) => a.index - b.index)
          .map((item: any) => item.embedding);

        if (embeddings.length !== texts.length) {
          throw new Error(
            `Expected ${texts.length} embeddings, got ${embeddings.length}`
          );
        }

        return embeddings;
      } catch (error) {
        lastError = error as Error;

        // 如果是最后一次尝试，直接抛出错误
        if (attempt === this.maxRetries - 1) {
          break;
        }

        // 等待后重试
        await this.sleep(this.retryDelay * Math.pow(2, attempt));
      }
    }

    throw new Error(
      `Failed to get embeddings after ${this.maxRetries} attempts: ${lastError?.message}`
    );
  }

  /**
   * 计算两个向量之间的余弦相似度
   */
  similarity(vec1: number[], vec2: number[]): number {
    return cosineSimilarity(vec1, vec2);
  }

  /**
   * 睡眠函数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 验证 API 密钥是否有效
   */
  async validateApiKey(): Promise<boolean> {
    try {
      await this.embed('test');
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * 获取模型信息
   */
  getModelInfo(): { model: string; batchSize: number } {
    return {
      model: this.model,
      batchSize: this.batchSize,
    };
  }
}
