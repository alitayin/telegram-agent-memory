/**
 * Vector Engine Unit Tests
 * 向量化引擎单元测试
 */

import { cosineSimilarity } from '../../src/vector/VectorEngine';
import { OpenAIEmbedding } from '../../src/vector/OpenAIEmbedding';
import { LocalEmbedding } from '../../src/vector/LocalEmbedding';

describe('cosineSimilarity', () => {
  test('should calculate similarity for identical vectors', () => {
    const vec1 = [1, 2, 3];
    const vec2 = [1, 2, 3];
    const similarity = cosineSimilarity(vec1, vec2);
    expect(similarity).toBeCloseTo(1.0, 5);
  });

  test('should calculate similarity for orthogonal vectors', () => {
    const vec1 = [1, 0, 0];
    const vec2 = [0, 1, 0];
    const similarity = cosineSimilarity(vec1, vec2);
    expect(similarity).toBeCloseTo(0.0, 5);
  });

  test('should calculate similarity for opposite vectors', () => {
    const vec1 = [1, 2, 3];
    const vec2 = [-1, -2, -3];
    const similarity = cosineSimilarity(vec1, vec2);
    expect(similarity).toBeCloseTo(-1.0, 5);
  });

  test('should handle zero vectors', () => {
    const vec1 = [0, 0, 0];
    const vec2 = [1, 2, 3];
    const similarity = cosineSimilarity(vec1, vec2);
    expect(similarity).toBe(0);
  });

  test('should throw error for mismatched dimensions', () => {
    const vec1 = [1, 2, 3];
    const vec2 = [1, 2];
    expect(() => cosineSimilarity(vec1, vec2)).toThrow('Vector dimensions mismatch');
  });

  test('should handle empty vectors', () => {
    const vec1: number[] = [];
    const vec2: number[] = [];
    const similarity = cosineSimilarity(vec1, vec2);
    expect(similarity).toBe(0);
  });
});

describe('LocalEmbedding', () => {
  let engine: LocalEmbedding;

  beforeEach(() => {
    engine = new LocalEmbedding({
      dimensions: 128,
      minWordFreq: 1,
      maxVocabSize: 1000,
    });
  });

  test('should create embeddings with correct dimensions', async () => {
    const text = 'Hello world';
    const vector = await engine.embed(text);
    expect(vector).toHaveLength(128);
  });

  test('should create normalized vectors', async () => {
    const text = 'Test message';
    const vector = await engine.embed(text);
    const magnitude = Math.sqrt(vector.reduce((sum: number, val: number) => sum + val * val, 0));
    expect(magnitude).toBeCloseTo(1.0, 5);
  });

  test('should handle empty text', async () => {
    const vector = await engine.embed('');
    expect(vector).toHaveLength(128);
    expect(vector.every((v: number) => v === 0)).toBe(true);
  });

  test('should create similar vectors for similar texts', async () => {
    const text1 = 'The cat sits on the mat';
    const text2 = 'A cat is sitting on a mat';

    const vec1 = await engine.embed(text1);
    const vec2 = await engine.embed(text2);

    const similarity = engine.similarity(vec1, vec2);
    expect(similarity).toBeGreaterThan(0.3);
  });

  test('should batch embed multiple texts', async () => {
    const texts = ['First text', 'Second text', 'Third text'];
    const vectors = await engine.embedBatch(texts);

    expect(vectors).toHaveLength(3);
    vectors.forEach((vec: number[]) => {
      expect(vec).toHaveLength(128);
    });
  });

  test('should train on documents', async () => {
    const docs = [
      'Document one about cats',
      'Document two about dogs',
      'Document three about programming',
    ];

    await engine.train(docs);
    const info = engine.getVocabularyInfo();

    expect(info.documentCount).toBe(3);
    expect(info.size).toBeGreaterThan(0);
  });

  test('should handle Chinese text', async () => {
    const text = '你好世界';
    const vector = await engine.embed(text);
    expect(vector).toHaveLength(128);
  });
});

describe('OpenAIEmbedding', () => {
  let engine: OpenAIEmbedding;
  const mockApiKey = 'test-api-key';

  beforeEach(() => {
    engine = new OpenAIEmbedding({
      apiKey: mockApiKey,
      model: 'text-embedding-3-small',
      batchSize: 10,
      maxRetries: 2,
      retryDelay: 100,
    });
  });

  test('should initialize with correct config', () => {
    const info = engine.getModelInfo();
    expect(info.model).toBe('text-embedding-3-small');
    expect(info.batchSize).toBe(10);
  });

  test('should calculate similarity correctly', () => {
    const vec1 = [1, 0, 0];
    const vec2 = [0, 1, 0];
    const similarity = engine.similarity(vec1, vec2);
    expect(similarity).toBeCloseTo(0.0, 5);
  });

  // Note: The following tests require mocking fetch or actual API calls
  // They are skipped by default to avoid API costs during testing

  test.skip('should embed single text', async () => {
    const text = 'Hello world';
    const vector = await engine.embed(text);
    expect(Array.isArray(vector)).toBe(true);
    expect(vector.length).toBeGreaterThan(0);
  });

  test.skip('should batch embed multiple texts', async () => {
    const texts = ['First', 'Second', 'Third'];
    const vectors = await engine.embedBatch(texts);
    expect(vectors).toHaveLength(3);
  });

  test.skip('should handle large batches', async () => {
    const texts = Array.from({ length: 25 }, (_, i) => `Text ${i}`);
    const vectors = await engine.embedBatch(texts);
    expect(vectors).toHaveLength(25);
  });

  test.skip('should validate API key', async () => {
    const isValid = await engine.validateApiKey();
    expect(typeof isValid).toBe('boolean');
  });
});
