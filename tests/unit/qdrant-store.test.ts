/**
 * Qdrant Store Unit Tests
 * Qdrant 存储单元测试
 */

import { QdrantStore, QdrantStoreConfig } from '../../src/storage/QdrantStore';
import { Memory } from '../../src/core/types';
import { v4 as uuidv4 } from 'uuid';

// Mock Qdrant client
jest.mock('@qdrant/js-client-rest');

describe('QdrantStore', () => {
  let store: QdrantStore;
  let mockClient: any;

  const config: QdrantStoreConfig = {
    url: 'http://localhost:6333',
    collectionName: 'test_memories',
    vectorSize: 1536,
  };

  beforeEach(() => {
    const { QdrantClient } = require('@qdrant/js-client-rest');
    mockClient = {
      getCollections: jest.fn().mockResolvedValue({ collections: [] }),
      createCollection: jest.fn().mockResolvedValue({}),
      upsert: jest.fn().mockResolvedValue({}),
      retrieve: jest.fn().mockResolvedValue([]),
      search: jest.fn().mockResolvedValue([]),
      scroll: jest.fn().mockResolvedValue({ points: [] }),
      delete: jest.fn().mockResolvedValue({}),
      deleteCollection: jest.fn().mockResolvedValue({}),
      getCollection: jest.fn().mockResolvedValue({ points_count: 0 }),
    };
    QdrantClient.mockImplementation(() => mockClient);

    store = new QdrantStore(config);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('initialize', () => {
    it('should create collection if it does not exist', async () => {
      await store.initialize();

      expect(mockClient.getCollections).toHaveBeenCalled();
      expect(mockClient.createCollection).toHaveBeenCalledWith(
        'test_memories',
        expect.objectContaining({
          vectors: {
            size: 1536,
            distance: 'Cosine',
          },
        })
      );
    });

    it('should not create collection if it already exists', async () => {
      mockClient.getCollections.mockResolvedValue({
        collections: [{ name: 'test_memories' }],
      });

      await store.initialize();

      expect(mockClient.getCollections).toHaveBeenCalled();
      expect(mockClient.createCollection).not.toHaveBeenCalled();
    });
  });

  describe('save', () => {
    it('should save memory with embedding', async () => {
      const memory: Memory = {
        id: uuidv4(),
        content: 'Test memory',
        embedding: new Array(1536).fill(0.1),
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = await store.save(memory);

      expect(mockClient.upsert).toHaveBeenCalledWith(
        'test_memories',
        expect.objectContaining({
          wait: true,
          points: expect.arrayContaining([
            expect.objectContaining({
              id: memory.id,
              vector: memory.embedding,
            }),
          ]),
        })
      );
      expect(result).toEqual(memory);
    });

    it('should throw error if memory has no embedding', async () => {
      const memory: Memory = {
        id: uuidv4(),
        content: 'Test memory',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await expect(store.save(memory)).rejects.toThrow('Memory must have an embedding vector');
    });
  });

  describe('findById', () => {
    it('should return memory if found', async () => {
      const memoryId = uuidv4();
      const mockPoint = {
        id: memoryId,
        vector: new Array(1536).fill(0.1),
        payload: {
          content: 'Test memory',
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date().toISOString(),
          tags: [],
          importance: 0.5,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          accessCount: 0,
          version: 1,
        },
      };

      mockClient.retrieve.mockResolvedValue([mockPoint]);

      const result = await store.findById(memoryId);

      expect(mockClient.retrieve).toHaveBeenCalledWith('test_memories', {
        ids: [memoryId],
        with_payload: true,
        with_vector: true,
      });
      expect(result).not.toBeNull();
      expect(result?.id).toBe(memoryId);
    });

    it('should return null if memory not found', async () => {
      mockClient.retrieve.mockResolvedValue([]);

      const result = await store.findById('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('findByUser', () => {
    it('should find memories by user ID', async () => {
      const mockPoints = [
        {
          id: uuidv4(),
          vector: new Array(1536).fill(0.1),
          payload: {
            content: 'Memory 1',
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date().toISOString(),
            tags: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            accessCount: 0,
            version: 1,
          },
        },
      ];

      mockClient.scroll.mockResolvedValue({ points: mockPoints });

      const result = await store.findByUser('user1');

      expect(mockClient.scroll).toHaveBeenCalledWith(
        'test_memories',
        expect.objectContaining({
          filter: {
            must: [{ key: 'userId', match: { value: 'user1' } }],
          },
        })
      );
      expect(result).toHaveLength(1);
      expect(result[0].metadata.userId).toBe('user1');
    });
  });

  describe('searchByVector', () => {
    it('should search memories by vector', async () => {
      const queryVector = new Array(1536).fill(0.2);
      const mockResults = [
        {
          id: uuidv4(),
          score: 0.95,
          vector: new Array(1536).fill(0.1),
          payload: {
            content: 'Similar memory',
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date().toISOString(),
            tags: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            accessCount: 0,
            version: 1,
          },
        },
      ];

      mockClient.search.mockResolvedValue(mockResults);

      const result = await store.searchByVector(queryVector, { limit: 5 });

      expect(mockClient.search).toHaveBeenCalledWith(
        'test_memories',
        expect.objectContaining({
          vector: queryVector,
          limit: 5,
        })
      );
      expect(result).toHaveLength(1);
    });

    it('should apply filters in vector search', async () => {
      const queryVector = new Array(1536).fill(0.2);
      mockClient.search.mockResolvedValue([]);

      await store.searchByVector(queryVector, {
        userId: 'user1',
        category: 'preference',
        limit: 10,
      });

      expect(mockClient.search).toHaveBeenCalledWith(
        'test_memories',
        expect.objectContaining({
          filter: {
            must: expect.arrayContaining([
              { key: 'userId', match: { value: 'user1' } },
              { key: 'category', match: { value: 'preference' } },
            ]),
          },
        })
      );
    });
  });

  describe('delete', () => {
    it('should delete memory by ID', async () => {
      const memoryId = uuidv4();

      const result = await store.delete(memoryId);

      expect(mockClient.delete).toHaveBeenCalledWith('test_memories', {
        wait: true,
        points: [memoryId],
      });
      expect(result).toBe(true);
    });
  });

  describe('update', () => {
    it('should update existing memory', async () => {
      const memoryId = uuidv4();
      const existingMemory: Memory = {
        id: memoryId,
        content: 'Original content',
        embedding: new Array(1536).fill(0.1),
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockClient.retrieve.mockResolvedValue([
        {
          id: memoryId,
          vector: existingMemory.embedding,
          payload: {
            content: existingMemory.content,
            userId: existingMemory.metadata.userId,
            chatId: existingMemory.metadata.chatId,
            timestamp: existingMemory.metadata.timestamp.toISOString(),
            tags: [],
            createdAt: existingMemory.createdAt.toISOString(),
            updatedAt: existingMemory.updatedAt.toISOString(),
            accessCount: 0,
            version: 1,
          },
        },
      ]);

      const updates = { content: 'Updated content' };
      const result = await store.update(memoryId, updates);

      expect(result.content).toBe('Updated content');
      expect(mockClient.upsert).toHaveBeenCalled();
    });

    it('should throw error if memory not found', async () => {
      mockClient.retrieve.mockResolvedValue([]);

      await expect(store.update('nonexistent', { content: 'New' })).rejects.toThrow(
        'Memory with id nonexistent not found'
      );
    });
  });

  describe('clear', () => {
    it('should clear all memories for a user', async () => {
      await store.clear('user1');

      expect(mockClient.delete).toHaveBeenCalledWith('test_memories', {
        wait: true,
        filter: {
          must: [{ key: 'userId', match: { value: 'user1' } }],
        },
      });
    });

    it('should clear all memories if no user specified', async () => {
      await store.clear();

      expect(mockClient.deleteCollection).toHaveBeenCalledWith('test_memories');
      expect(mockClient.createCollection).toHaveBeenCalled();
    });
  });

  describe('bulkDelete', () => {
    it('should delete multiple memories', async () => {
      const ids = [uuidv4(), uuidv4(), uuidv4()];

      const result = await store.bulkDelete(ids);

      expect(mockClient.delete).toHaveBeenCalledWith('test_memories', {
        wait: true,
        points: ids,
      });
      expect(result).toBe(3);
    });
  });

  describe('transactions', () => {
    it('should buffer operations during transaction', async () => {
      const memory: Memory = {
        id: uuidv4(),
        content: 'Test memory',
        embedding: new Array(1536).fill(0.1),
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await store.beginTransaction();
      await store.save(memory);

      // Should not call upsert yet
      expect(mockClient.upsert).not.toHaveBeenCalled();

      await store.commit();

      // Now it should be called
      expect(mockClient.upsert).toHaveBeenCalled();
    });

    it('should discard operations on rollback', async () => {
      const memory: Memory = {
        id: uuidv4(),
        content: 'Test memory',
        embedding: new Array(1536).fill(0.1),
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await store.beginTransaction();
      await store.save(memory);
      await store.rollback();

      // Should not call upsert
      expect(mockClient.upsert).not.toHaveBeenCalled();
    });
  });
});
