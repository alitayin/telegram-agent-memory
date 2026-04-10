import { InMemoryStorage } from '../../src/storage/in-memory';
import { Memory, MemoryLevel, FactType, FactCategory } from '../../src/core/types';

describe('InMemoryStorage', () => {
  let storage: InMemoryStorage;

  beforeEach(() => {
    storage = new InMemoryStorage();
  });

  describe('save and get', () => {
    it('should save and retrieve a memory', async () => {
      const memory: Memory = {
        id: 'test-1',
        content: 'Test memory',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await storage.save(memory);
      const retrieved = await storage.get('test-1');

      expect(retrieved).toBeDefined();
      expect(retrieved?.content).toBe('Test memory');
      expect(retrieved?.metadata.userId).toBe('user1');
    });

    it('should save memory with new fields', async () => {
      const memory: Memory = {
        id: 'test-2',
        content: 'Test memory with new fields',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        extractedFacts: [
          { content: 'User likes pizza', type: 'preference' as FactType, category: 'preference' as FactCategory, importance: 0.8, confidence: 0.9 }
        ],
        importance: 0.8,
        accessCount: 5,
        lastAccessedAt: new Date(),
        expiresAt: new Date(Date.now() + 86400000),
        level: 'user' as MemoryLevel,
        version: 1,
      };

      await storage.save(memory);
      const retrieved = await storage.get('test-2');

      expect(retrieved).toBeDefined();
      expect(retrieved?.extractedFacts).toHaveLength(1);
      expect(retrieved?.extractedFacts?.[0].text).toBe('User likes pizza');
      expect(retrieved?.importance).toBe(0.8);
      expect(retrieved?.level).toBe('user');
      expect(retrieved?.version).toBe(1);
    });

    it('should return null for non-existent memory', async () => {
      const retrieved = await storage.get('non-existent');
      expect(retrieved).toBeNull();
    });
  });

  describe('update', () => {
    it('should update a memory', async () => {
      const memory: Memory = {
        id: 'test-1',
        content: 'Original content',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await storage.save(memory);
      await storage.update('test-1', { content: 'Updated content' });

      const retrieved = await storage.get('test-1');
      expect(retrieved?.content).toBe('Updated content');
    });

    it('should update importance and other new fields', async () => {
      const memory: Memory = {
        id: 'test-3',
        content: 'Test memory',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        importance: 0.5,
      };

      await storage.save(memory);
      await storage.update('test-3', { importance: 0.9, accessCount: 10 });

      const retrieved = await storage.get('test-3');
      expect(retrieved?.importance).toBe(0.9);
      expect(retrieved?.accessCount).toBe(10);
    });

    it('should throw error when updating non-existent memory', async () => {
      await expect(
        storage.update('non-existent', { content: 'New content' })
      ).rejects.toThrow();
    });
  });

  describe('delete', () => {
    it('should delete a memory', async () => {
      const memory: Memory = {
        id: 'test-1',
        content: 'Test memory',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await storage.save(memory);
      await storage.delete('test-1');

      const retrieved = await storage.get('test-1');
      expect(retrieved).toBeNull();
    });
  });

  describe('search', () => {
    beforeEach(async () => {
      const memories: Memory[] = [
        {
          id: '1',
          content: 'Memory 1',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date('2024-01-01'),
            tags: ['tag1', 'tag2'],
            category: 'cat1',
            importance: 0.8,
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.8,
          level: 'user' as MemoryLevel,
        },
        {
          id: '2',
          content: 'Memory 2',
          metadata: {
            userId: 'user1',
            chatId: 'chat2',
            timestamp: new Date('2024-01-02'),
            tags: ['tag2', 'tag3'],
            category: 'cat2',
            importance: 0.6,
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.6,
          level: 'session' as MemoryLevel,
        },
        {
          id: '3',
          content: 'Memory 3',
          metadata: {
            userId: 'user2',
            chatId: 'chat1',
            timestamp: new Date('2024-01-03'),
            tags: ['tag1'],
            category: 'cat1',
            importance: 0.9,
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.9,
          level: 'user' as MemoryLevel,
        },
      ];

      for (const memory of memories) {
        await storage.save(memory);
      }
    });

    it('should filter by userId', async () => {
      const results = await storage.search({ userId: 'user1' });
      expect(results).toHaveLength(2);
      expect(results.every(m => m.metadata.userId === 'user1')).toBe(true);
    });

    it('should filter by chatId', async () => {
      const results = await storage.search({ chatId: 'chat1' });
      expect(results).toHaveLength(2);
      expect(results.every(m => m.metadata.chatId === 'chat1')).toBe(true);
    });

    it('should filter by tags', async () => {
      const results = await storage.search({ tags: ['tag1'] });
      expect(results).toHaveLength(2);
    });

    it('should filter by category', async () => {
      const results = await storage.search({ category: 'cat1' });
      expect(results).toHaveLength(2);
    });

    it('should filter by importance', async () => {
      const results = await storage.search({ minImportance: 0.7 });
      expect(results).toHaveLength(2);
      expect(results.every(m => (m.importance ?? 0) >= 0.7)).toBe(true);
    });

    it('should apply limit', async () => {
      const results = await storage.search({ limit: 2 });
      expect(results).toHaveLength(2);
    });

    it('should sort by timestamp', async () => {
      const results = await storage.search({ sortBy: 'timestamp', sortOrder: 'asc' });
      expect(results[0].id).toBe('1');
      expect(results[2].id).toBe('3');
    });
  });

  describe('new query methods', () => {
    beforeEach(async () => {
      const now = Date.now();
      const memories: Memory[] = [
        {
          id: '1',
          content: 'High importance memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
            category: 'work',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.9,
          level: 'user' as MemoryLevel,
        },
        {
          id: '2',
          content: 'Low importance memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
            category: 'personal',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.3,
          level: 'session' as MemoryLevel,
        },
        {
          id: '3',
          content: 'Expired memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          expiresAt: new Date(now - 86400000), // Expired yesterday
          level: 'agent' as MemoryLevel,
        },
      ];

      for (const memory of memories) {
        await storage.save(memory);
      }
    });

    it('should find memories by importance', async () => {
      const results = await storage.findByImportance(0.8);
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('1');
    });

    it('should find expired memories', async () => {
      const results = await storage.findExpired();
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('3');
    });

    it('should find memories by level', async () => {
      const results = await storage.findByLevel('user');
      expect(results).toHaveLength(1);
      expect(results[0].level).toBe('user');
    });

    it('should find memories by category', async () => {
      const results = await storage.findByCategory('work');
      expect(results).toHaveLength(1);
      expect(results[0].metadata.category).toBe('work');
    });
  });

  describe('bulk operations', () => {
    beforeEach(async () => {
      const memories: Memory[] = [
        {
          id: '1',
          content: 'Memory 1',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: '2',
          content: 'Memory 2',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: '3',
          content: 'Memory 3',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      for (const memory of memories) {
        await storage.save(memory);
      }
    });

    it('should bulk update memories', async () => {
      const count = await storage.bulkUpdate([
        { id: '1', updates: { importance: 0.8 } },
        { id: '2', updates: { importance: 0.9 } },
      ]);

      expect(count).toBe(2);

      const memory1 = await storage.get('1');
      const memory2 = await storage.get('2');

      expect(memory1?.importance).toBe(0.8);
      expect(memory2?.importance).toBe(0.9);
    });

    it('should bulk delete memories', async () => {
      const count = await storage.bulkDelete(['1', '2']);

      expect(count).toBe(2);

      const memory1 = await storage.get('1');
      const memory2 = await storage.get('2');
      const memory3 = await storage.get('3');

      expect(memory1).toBeNull();
      expect(memory2).toBeNull();
      expect(memory3).toBeDefined();
    });
  });

  describe('transactions', () => {
    it('should support transaction methods', async () => {
      // These are no-op for in-memory storage but should not throw
      await expect(storage.beginTransaction()).resolves.not.toThrow();
      await expect(storage.commit()).resolves.not.toThrow();
      await expect(storage.rollback()).resolves.not.toThrow();
    });
  });

  describe('clear', () => {
    it('should clear all memories', async () => {
      await storage.save({
        id: '1',
        content: 'Memory 1',
        metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await storage.clear();
      const count = await storage.count();
      expect(count).toBe(0);
    });

    it('should clear memories for specific user', async () => {
      await storage.save({
        id: '1',
        content: 'Memory 1',
        metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await storage.save({
        id: '2',
        content: 'Memory 2',
        metadata: { userId: 'user2', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await storage.clear('user1');
      const count = await storage.count();
      expect(count).toBe(1);

      const remaining = await storage.get('2');
      expect(remaining).toBeDefined();
    });
  });
});
