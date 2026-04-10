/**
 * Qdrant Integration Test
 * 集成测试：验证 Qdrant 与其他组件的集成
 */

import { QdrantStore } from '../../src/storage/QdrantStore';
import { OpenAIEmbedding } from '../../src/vector/OpenAIEmbedding';
import { Memory } from '../../src/core/types';
import { v4 as uuidv4 } from 'uuid';

// 这是一个集成测试，需要实际的 Qdrant 服务
// 默认跳过，可以通过环境变量启用
const QDRANT_INTEGRATION_TEST = process.env.QDRANT_INTEGRATION_TEST === 'true';

describe.skip('Qdrant Integration', () => {
  let store: QdrantStore;
  let embedding: OpenAIEmbedding;

  beforeAll(async () => {
    if (!QDRANT_INTEGRATION_TEST) {
      console.log('Skipping Qdrant integration tests. Set QDRANT_INTEGRATION_TEST=true to run.');
      return;
    }

    store = new QdrantStore({
      url: process.env.QDRANT_URL || 'http://localhost:6333',
      apiKey: process.env.QDRANT_API_KEY,
      collectionName: 'test_integration',
      vectorSize: 1536,
    });

    embedding = new OpenAIEmbedding({
      apiKey: process.env.OPENAI_API_KEY!,
      model: 'text-embedding-3-small',
    });

    await store.initialize();
  });

  afterAll(async () => {
    if (QDRANT_INTEGRATION_TEST && store) {
      await store.clear();
    }
  });

  it('should save and search memories with real embeddings', async () => {
    const content = 'User loves programming in TypeScript';
    const vector = await embedding.embed(content);

    const memory: Memory = {
      id: uuidv4(),
      content,
      embedding: vector,
      metadata: {
        userId: 'test-user',
        chatId: 'test-chat',
        timestamp: new Date(),
        category: 'interest',
        importance: 0.8,
        source: 'user',
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await store.save(memory);

    // 搜索相似内容
    const queryVector = await embedding.embed('What programming languages does the user like?');
    const results = await store.searchByVector(queryVector, { limit: 5 });

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].content).toContain('TypeScript');
  });

  it('should handle multiple memories and filter by user', async () => {
    const memories = [
      'User prefers coffee',
      'User lives in San Francisco',
      'User is learning React',
    ];

    for (const content of memories) {
      const vector = await embedding.embed(content);
      const memory: Memory = {
        id: uuidv4(),
        content,
        embedding: vector,
        metadata: {
          userId: 'test-user-2',
          chatId: 'test-chat',
          timestamp: new Date(),
          source: 'user',
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await store.save(memory);
    }

    const userMemories = await store.findByUser('test-user-2');
    expect(userMemories.length).toBe(3);
  });

  it('should perform semantic search across categories', async () => {
    const testData = [
      { content: 'User enjoys hiking', category: 'hobby' },
      { content: 'User works as a software engineer', category: 'work' },
      { content: 'User has a dog named Max', category: 'personal' },
    ];

    for (const data of testData) {
      const vector = await embedding.embed(data.content);
      const memory: Memory = {
        id: uuidv4(),
        content: data.content,
        embedding: vector,
        metadata: {
          userId: 'test-user-3',
          chatId: 'test-chat',
          timestamp: new Date(),
          category: data.category,
          source: 'user',
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await store.save(memory);
    }

    // 搜索工作相关内容
    const queryVector = await embedding.embed('What is the user\'s profession?');
    const results = await store.searchByVector(queryVector, {
      userId: 'test-user-3',
      category: 'work',
      limit: 5,
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results[0].content).toContain('software engineer');
  });
});
