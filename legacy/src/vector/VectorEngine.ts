/**
 * Vector Engine Interface
 * 向量化引擎接口，用于将文本转换为向量表示并计算相似度
 */

export interface VectorEngine {
  /**
   * 将单个文本转换为向量
   * @param text 输入文本
   * @returns 向量数组
   */
  embed(text: string): Promise<number[]>;

  /**
   * 批量将文本转换为向量（优化性能）
   * @param texts 输入文本数组
   * @returns 向量数组的数组
   */
  embedBatch(texts: string[]): Promise<number[][]>;

  /**
   * 计算两个向量之间的相似度（余弦相似度）
   * @param vec1 第一个向量
   * @param vec2 第二个向量
   * @returns 相似度分数 (0-1)
   */
  similarity(vec1: number[], vec2: number[]): number;
}

/**
 * 计算余弦相似度
 * @param vec1 第一个向量
 * @param vec2 第二个向量
 * @returns 相似度分数 (0-1)，如果向量长度不匹配或为零向量则返回 0
 */
export function cosineSimilarity(vec1: number[], vec2: number[]): number {
  if (vec1.length !== vec2.length) {
    throw new Error(`Vector dimensions mismatch: ${vec1.length} vs ${vec2.length}`);
  }

  if (vec1.length === 0) {
    return 0;
  }

  let dotProduct = 0;
  let norm1 = 0;
  let norm2 = 0;

  for (let i = 0; i < vec1.length; i++) {
    dotProduct += vec1[i] * vec2[i];
    norm1 += vec1[i] * vec1[i];
    norm2 += vec2[i] * vec2[i];
  }

  const magnitude = Math.sqrt(norm1) * Math.sqrt(norm2);

  if (magnitude === 0) {
    return 0;
  }

  return dotProduct / magnitude;
}

/**
 * 向量引擎配置
 */
export interface VectorEngineConfig {
  type: 'openai' | 'local';
  apiKey?: string;
  model?: string;
  batchSize?: number;
  maxRetries?: number;
  retryDelay?: number;
}
