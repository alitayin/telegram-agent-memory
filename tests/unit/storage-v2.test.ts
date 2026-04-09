/**
 * SQLite Storage V2 Tests
 * 测试智能记忆系统的新存储特性
 */

import { SQLiteStore } from '../../src/storage/SQLiteStore';
import { Memory, MemoryLevel, FactType } from '../../src/core/types';
import * as fs from 'fs';
import * as path from 'path';

describe('SQLiteStore V2 Features', () => {
  let store: SQLiteStore;
  const testDbPath = path.join(__dirname, '../../test-storage-v2.db');

  beforeEach(() => {
    // Remove test database if exists
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }

    store = new SQLiteStore({ dbPath: testDbPath });
  });

  afterEach(() => {
    store.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  describe('Extended Memory Data Structure', () => {
    it('should save and retrieve memory with extractedFacts', async () => {
      const memory: Memory = {
        id: 'test-1',
        content: 'User likes pizza',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        extractedFacts: [
          { content: 'likes pizza', type: 'preference' as const, confidence: 0.95 },
          { content: 'prefers Italian food', type: 'preference' as const, confidence: 0.85 },
        ],
      };

      await store.save(memory);
      const retrieved = await store.findById('test-1');

      expect(retrieved).toBeDefined();
      expect(retrieved?.extractedFacts).toHaveLength(2);
      expect(retrieved?.extractedFacts?.[0].content).toBe('likes pizza');
      expect(retrieved?.extractedFacts?.[0].type).toBe('preference');
      expect(retrieved?.extractedFacts?.[0].confidence).toBe(0.95);
    });

    it('should save and retrieve memory with importance score', async () => {
      const memory: Memory = {
        id: 'test-2',
        content: 'Important user preference',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        importance: 0.92,
      };

      await store.save(memory);
      const retrieved = await store.findById('test-2');

      expect(retrieved?.importance).toBe(0.92);
    });

    it('should save and retrieve memory with access tracking', async () => {
      const memory: Memory = {
        id: 'test-3',
        content: 'Frequently accessed memory',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        accessCount: 15,
        lastAccessedAt: new Date(),
      };

      await store.save(memory);
      const retrieved = await store.findById('test-3');

      expect(retrieved?.accessCount).toBe(15);
      expect(retrieved?.lastAccessedAt).toBeDefined();
    });

    it('should save and retrieve memory with expiration', async () => {
      const expiresAt = new Date(Date.now() + 86400000); // 24 hours from now
      const memory: Memory = {
        id: 'test-4',
        content: 'Temporary memory',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        expiresAt,
      };

      await store.save(memory);
      const retrieved = await store.findById('test-4');

      expect(retrieved?.expiresAt).toBeDefined();
      expect(retrieved?.expiresAt?.getTime()).toBe(expiresAt.getTime());
    });

    it('should save and retrieve memory with level', async () => {
      const memory: Memory = {
        id: 'test-5',
        content: 'User level memory',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        level: 'user',
      };

      await store.save(memory);
      const retrieved = await store.findById('test-5');

      expect(retrieved?.level).toBe('user');
    });

    it('should save and retrieve memory with version', async () => {
      const memory: Memory = {
        id: 'test-6',
        content: 'Versioned memory',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 3,
      };

      await store.save(memory);
      const retrieved = await store.findById('test-6');

      expect(retrieved?.version).toBe(3);
    });

    it('should save memory with all new fields combined', async () => {
      const memory: Memory = {
        id: 'test-7',
        content: 'Complete memory with all V2 fields',
        metadata: {
          userId: 'user1',
          chatId: 'chat1',
          timestamp: new Date(),
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        extractedFacts: [
          { content: 'works at Google', type: 'entity' as const, confidence: 0.98 },
        ],
        importance: 0.88,
        accessCount: 10,
        lastAccessedAt: new Date(),
        expiresAt: new Date(Date.now() + 86400000),
        level: 'user',
        version: 2,
      };

      await store.save(memory);
      const retrieved = await store.findById('test-7');

      expect(retrieved).toBeDefined();
      expect(retrieved?.extractedFacts).toHaveLength(1);
      expect(retrieved?.importance).toBe(0.88);
      expect(retrieved?.accessCount).toBe(10);
      expect(retrieved?.lastAccessedAt).toBeDefined();
      expect(retrieved?.expiresAt).toBeDefined();
      expect(retrieved?.level).toBe('user');
      expect(retrieved?.version).toBe(2);
    });
  });

  describe('findByImportance()', () => {
    beforeEach(async () => {
      const memories: Memory[] = [
        {
          id: '1',
          content: 'High importance',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.95,
        },
        {
          id: '2',
          content: 'Medium importance',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.65,
        },
        {
          id: '3',
          content: 'Low importance',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.25,
        },
      ];

      for (const memory of memories) {
        await store.save(memory);
      }
    });

    it('should find memories above importance threshold', async () => {
      const results = await store.findByImportance(0.7);
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('1');
      expect(results[0].importance).toBe(0.95);
    });

    it('should find all memories with importance >= 0.5', async () => {
      const results = await store.findByImportance(0.5);
      expect(results).toHaveLength(2);
      expect(results.every(m => (m.importance ?? 0) >= 0.5)).toBe(true);
    });

    it('should return empty array when no memories meet threshold', async () => {
      const results = await store.findByImportance(0.99);
      expect(results).toHaveLength(0);
    });

    it('should support query options with findByImportance', async () => {
      const results = await store.findByImportance(0.2, { limit: 2 });
      expect(results).toHaveLength(2);
    });
  });

  describe('findExpired()', () => {
    beforeEach(async () => {
      const now = Date.now();
      const memories: Memory[] = [
        {
          id: '1',
          content: 'Expired yesterday',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          expiresAt: new Date(now - 86400000),
        },
        {
          id: '2',
          content: 'Expires tomorrow',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          expiresAt: new Date(now + 86400000),
        },
        {
          id: '3',
          content: 'No expiration',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: '4',
          content: 'Expired one hour ago',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          expiresAt: new Date(now - 3600000),
        },
      ];

      for (const memory of memories) {
        await store.save(memory);
      }
    });

    it('should find all expired memories', async () => {
      const results = await store.findExpired();
      expect(results).toHaveLength(2);
      expect(results.map(m => m.id).sort()).toEqual(['1', '4']);
    });

    it('should not include memories without expiration', async () => {
      const results = await store.findExpired();
      expect(results.every(m => m.expiresAt !== undefined)).toBe(true);
    });

    it('should not include future expiration dates', async () => {
      const results = await store.findExpired();
      const now = Date.now();
      expect(results.every(m => m.expiresAt!.getTime() <= now)).toBe(true);
    });

    it('should support query options with findExpired', async () => {
      const results = await store.findExpired({ limit: 1 });
      expect(results).toHaveLength(1);
    });
  });

  describe('findByLevel()', () => {
    beforeEach(async () => {
      const memories: Memory[] = [
        {
          id: '1',
          content: 'User level memory',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          level: 'user',
        },
        {
          id: '2',
          content: 'Session level memory',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          level: 'session',
        },
        {
          id: '3',
          content: 'Agent level memory',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          level: 'agent',
        },
        {
          id: '4',
          content: 'Another user level memory',
          metadata: { userId: 'user2', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          level: 'user',
        },
      ];

      for (const memory of memories) {
        await store.save(memory);
      }
    });

    it('should find all user level memories', async () => {
      const results = await store.findByLevel('user');
      expect(results).toHaveLength(2);
      expect(results.every(m => m.level === 'user')).toBe(true);
    });

    it('should find all session level memories', async () => {
      const results = await store.findByLevel('session');
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('2');
    });

    it('should find all agent level memories', async () => {
      const results = await store.findByLevel('agent');
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('3');
    });

    it('should return empty array for non-existent level', async () => {
      const results = await store.findByLevel('nonexistent');
      expect(results).toHaveLength(0);
    });

    it('should support query options with findByLevel', async () => {
      const results = await store.findByLevel('user', { limit: 1 });
      expect(results).toHaveLength(1);
    });
  });

  describe('findByCategory()', () => {
    beforeEach(async () => {
      const memories: Memory[] = [
        {
          id: '1',
          content: 'Work memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
            category: 'work',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: '2',
          content: 'Personal memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
            category: 'personal',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: '3',
          content: 'Another work memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
            category: 'work',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      for (const memory of memories) {
        await store.save(memory);
      }
    });

    it('should find all memories in work category', async () => {
      const results = await store.findByCategory('work');
      expect(results).toHaveLength(2);
      expect(results.every(m => m.metadata.category === 'work')).toBe(true);
    });

    it('should find all memories in personal category', async () => {
      const results = await store.findByCategory('personal');
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('2');
    });

    it('should return empty array for non-existent category', async () => {
      const results = await store.findByCategory('nonexistent');
      expect(results).toHaveLength(0);
    });

    it('should support query options with findByCategory', async () => {
      const results = await store.findByCategory('work', { limit: 1 });
      expect(results).toHaveLength(1);
    });
  });

  describe('bulkUpdate()', () => {
    beforeEach(async () => {
      const memories: Memory[] = [
        {
          id: '1',
          content: 'Memory 1',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.5,
        },
        {
          id: '2',
          content: 'Memory 2',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.6,
        },
        {
          id: '3',
          content: 'Memory 3',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.7,
        },
      ];

      for (const memory of memories) {
        await store.save(memory);
      }
    });

    it('should update multiple memories at once', async () => {
      const count = await store.bulkUpdate([
        { id: '1', updates: { importance: 0.9 } },
        { id: '2', updates: { importance: 0.95 } },
      ]);

      expect(count).toBe(2);

      const memory1 = await store.findById('1');
      const memory2 = await store.findById('2');

      expect(memory1?.importance).toBe(0.9);
      expect(memory2?.importance).toBe(0.95);
    });

    it('should update different fields for different memories', async () => {
      const count = await store.bulkUpdate([
        { id: '1', updates: { importance: 0.8, accessCount: 10 } },
        { id: '2', updates: { level: 'user' as MemoryLevel } },
        { id: '3', updates: { expiresAt: new Date(Date.now() + 86400000) } },
      ]);

      expect(count).toBe(3);

      const memory1 = await store.findById('1');
      const memory2 = await store.findById('2');
      const memory3 = await store.findById('3');

      expect(memory1?.importance).toBe(0.8);
      expect(memory1?.accessCount).toBe(10);
      expect(memory2?.level).toBe('user');
      expect(memory3?.expiresAt).toBeDefined();
    });

    it('should skip non-existent memories', async () => {
      const count = await store.bulkUpdate([
        { id: '1', updates: { importance: 0.9 } },
        { id: 'nonexistent', updates: { importance: 0.95 } },
      ]);

      expect(count).toBe(1);
    });

    it('should handle empty update array', async () => {
      const count = await store.bulkUpdate([]);
      expect(count).toBe(0);
    });

    it('should update extractedFacts in bulk', async () => {
      const count = await store.bulkUpdate([
        {
          id: '1',
          updates: {
            extractedFacts: [
              { content: 'new fact', type: 'entity' as const, confidence: 0.9 },
            ],
          },
        },
      ]);

      expect(count).toBe(1);

      const memory = await store.findById('1');
      expect(memory?.extractedFacts).toHaveLength(1);
      expect(memory?.extractedFacts?.[0].content).toBe('new fact');
    });
  });

  describe('bulkDelete()', () => {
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
        {
          id: '4',
          content: 'Memory 4',
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      for (const memory of memories) {
        await store.save(memory);
      }
    });

    it('should delete multiple memories at once', async () => {
      const count = await store.bulkDelete(['1', '2']);
      expect(count).toBe(2);

      const memory1 = await store.findById('1');
      const memory2 = await store.findById('2');
      const memory3 = await store.findById('3');

      expect(memory1).toBeNull();
      expect(memory2).toBeNull();
      expect(memory3).toBeDefined();
    });

    it('should delete all specified memories', async () => {
      const count = await store.bulkDelete(['1', '2', '3', '4']);
      expect(count).toBe(4);

      const stats = await store.getStats();
      expect(stats.totalMemories).toBe(0);
    });

    it('should handle non-existent IDs gracefully', async () => {
      const count = await store.bulkDelete(['1', 'nonexistent', '2']);
      expect(count).toBe(2);
    });

    it('should handle empty ID array', async () => {
      const count = await store.bulkDelete([]);
      expect(count).toBe(0);
    });
  });

  describe('Transaction Support', () => {
    it('should support beginTransaction, commit, rollback', async () => {
      // Rollback before commit (transaction is still active)
      await expect(store.beginTransaction()).resolves.not.toThrow();
      await expect(store.rollback()).resolves.not.toThrow();
      // Commit (starts fresh transaction)
      await expect(store.beginTransaction()).resolves.not.toThrow();
      await expect(store.commit()).resolves.not.toThrow();
    });

    it('should commit transaction successfully', async () => {
      await store.beginTransaction();

      await store.save({
        id: '1',
        content: 'Memory in transaction',
        metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await store.commit();

      const memory = await store.findById('1');
      expect(memory).toBeDefined();
    });

    it('should rollback transaction on error', async () => {
      await store.beginTransaction();

      await store.save({
        id: '1',
        content: 'Memory in transaction',
        metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await store.rollback();

      const memory = await store.findById('1');
      expect(memory).toBeNull();
    });

    it('should handle nested operations in transaction', async () => {
      await store.beginTransaction();

      await store.save({
        id: '1',
        content: 'Memory 1',
        metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await store.save({
        id: '2',
        content: 'Memory 2',
        metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await store.update('1', { importance: 0.9 });

      await store.commit();

      const memory1 = await store.findById('1');
      const memory2 = await store.findById('2');

      expect(memory1).toBeDefined();
      expect(memory1?.importance).toBe(0.9);
      expect(memory2).toBeDefined();
    });
  });

  describe('Complex Queries with New Fields', () => {
    beforeEach(async () => {
      const now = Date.now();
      const memories: Memory[] = [
        {
          id: '1',
          content: 'High importance user memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
            category: 'work',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.9,
          level: 'user',
          accessCount: 20,
        },
        {
          id: '2',
          content: 'Low importance session memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
            category: 'personal',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.3,
          level: 'session',
          accessCount: 2,
          expiresAt: new Date(now + 86400000),
        },
        {
          id: '3',
          content: 'Expired agent memory',
          metadata: {
            userId: 'user1',
            chatId: 'chat1',
            timestamp: new Date(),
            category: 'work',
          },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: 0.5,
          level: 'agent',
          expiresAt: new Date(now - 86400000),
        },
      ];

      for (const memory of memories) {
        await store.save(memory);
      }
    });

    it('should combine importance and level filters', async () => {
      const results = await store.findByImportance(0.8);
      const userLevelResults = results.filter(m => m.level === 'user');
      expect(userLevelResults).toHaveLength(1);
      expect(userLevelResults[0].id).toBe('1');
    });

    it('should find high importance non-expired memories', async () => {
      const highImportance = await store.findByImportance(0.4);
      const expired = await store.findExpired();
      const expiredIds = new Set(expired.map(m => m.id));
      const nonExpired = highImportance.filter(m => !expiredIds.has(m.id));
      expect(nonExpired).toHaveLength(1);
      expect(nonExpired[0].id).toBe('1');
    });

    it('should search with multiple criteria', async () => {
      const results = await store.search({
        userId: 'user1',
        category: 'work',
        minImportance: 0.4,
      });

      expect(results.length).toBeGreaterThan(0);
      expect(results.every(m => m.metadata.category === 'work')).toBe(true);
      expect(results.every(m => (m.importance ?? 0) >= 0.4)).toBe(true);
    });
  });

  describe('Performance and Edge Cases', () => {
    it('should handle large bulk operations efficiently', async () => {
      const memories: Memory[] = [];
      for (let i = 0; i < 100; i++) {
        memories.push({
          id: `mem-${i}`,
          content: `Memory ${i}`,
          metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
          createdAt: new Date(),
          updatedAt: new Date(),
          importance: Math.random(),
        });
      }

      for (const memory of memories) {
        await store.save(memory);
      }

      const updates = memories.slice(0, 50).map(m => ({
        id: m.id,
        updates: { accessCount: 10 },
      }));

      const count = await store.bulkUpdate(updates);
      expect(count).toBe(50);
    });

    it('should handle null and undefined values correctly', async () => {
      const memory: Memory = {
        id: 'test-null',
        content: 'Memory with optional fields',
        metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await store.save(memory);
      const retrieved = await store.findById('test-null');

      expect(retrieved?.importance).toBeUndefined();
      expect(retrieved?.accessCount).toBe(0);
      expect(retrieved?.lastAccessedAt).toBeUndefined();
      expect(retrieved?.expiresAt).toBeUndefined();
      expect(retrieved?.level).toBeUndefined();
    });

    it('should handle empty extractedFacts array', async () => {
      const memory: Memory = {
        id: 'test-empty-facts',
        content: 'Memory with empty facts',
        metadata: { userId: 'user1', chatId: 'chat1', timestamp: new Date() },
        createdAt: new Date(),
        updatedAt: new Date(),
        extractedFacts: [],
      };

      await store.save(memory);
      const retrieved = await store.findById('test-empty-facts');

      expect(retrieved?.extractedFacts).toEqual([]);
    });
  });
});
