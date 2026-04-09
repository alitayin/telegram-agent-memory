# Vector Engine Module

向量化引擎模块，用于将文本转换为向量表示并计算相似度。

## 功能特性

- **多种实现方式**：支持 OpenAI Embeddings API 和本地 TF-IDF 模型
- **批量处理优化**：支持批量文本向量化，提高性能
- **错误处理和重试**：自动重试失败的 API 请求
- **余弦相似度计算**：高效的向量相似度计算

## 使用方法

### OpenAI Embedding

```typescript
import { OpenAIEmbedding } from './vector';

const engine = new OpenAIEmbedding({
  apiKey: process.env.OPENAI_API_KEY,
  model: 'text-embedding-3-small',
  batchSize: 100,
  maxRetries: 3,
  retryDelay: 1000,
});

// 单个文本嵌入
const vector = await engine.embed('Hello world');

// 批量嵌入
const vectors = await engine.embedBatch(['Text 1', 'Text 2', 'Text 3']);

// 计算相似度
const similarity = engine.similarity(vectors[0], vectors[1]);
```

### 本地 Embedding

```typescript
import { LocalEmbedding } from './vector';

const engine = new LocalEmbedding({
  dimensions: 384,
  minWordFreq: 1,
  maxVocabSize: 10000,
});

// 可选：训练 IDF 权重
await engine.train([
  'Document 1',
  'Document 2',
  'Document 3',
]);

// 嵌入文本
const vector = await engine.embed('Test message');
```

## API 参考

### VectorEngine 接口

```typescript
interface VectorEngine {
  embed(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
  similarity(vec1: number[], vec2: number[]): number;
}
```

### OpenAIEmbeddingConfig

```typescript
interface OpenAIEmbeddingConfig {
  apiKey: string;           // OpenAI API 密钥
  model?: string;           // 模型名称，默认 'text-embedding-3-small'
  batchSize?: number;       // 批量大小，默认 100
  maxRetries?: number;      // 最大重试次数，默认 3
  retryDelay?: number;      // 重试延迟（毫秒），默认 1000
  baseURL?: string;         // API 基础 URL
}
```

### LocalEmbeddingConfig

```typescript
interface LocalEmbeddingConfig {
  dimensions?: number;      // 向量维度，默认 384
  minWordFreq?: number;     // 最小词频，默认 1
  maxVocabSize?: number;    // 最大词汇表大小，默认 10000
}
```

## 性能优化

1. **批量处理**：使用 `embedBatch()` 而不是多次调用 `embed()`
2. **缓存向量**：将生成的向量缓存起来，避免重复计算
3. **合理的批量大小**：根据 API 限制和内存情况调整 `batchSize`

## 注意事项

- OpenAI Embedding 需要有效的 API 密钥
- 本地 Embedding 质量较低，仅适用于开发测试
- 生产环境建议使用 OpenAI 或其他专业的嵌入模型
- 向量维度必须一致才能计算相似度

## 未来改进

- [ ] 集成 transformers.js 支持更好的本地模型
- [ ] 支持 ONNX Runtime 加速推理
- [ ] 添加向量缓存机制
- [ ] 支持更多嵌入模型（Cohere, HuggingFace 等）
