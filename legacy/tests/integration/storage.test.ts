/**
 * Storage Layer Integration Tests
 * 测试 FileSystemStore 和 SQLiteStore 的完整功能
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import { FileSystemStore } from '../../src/storage/FileSystemStore';
import { SQLiteStore } from '../../src/storage/SQLiteStore';
import { Memory } from '../../src/core/types';

describe('Storage Integration Tests', () => {
  const testDir = path.join(__dirname, '../../test-data');

  afterAll(async () => {
    await fs.rm(testDir, { recursive: true, force: true });
  });

  const createTestMemory = (userId: string, chatId: string, content: string): Memory => ({
    id: '',
    content,
    metadata: {
      userId,
      chatId,
      timestamp: new Date(),
      importance: 0.8,
      tags: ['test'],
      category: 'conversation',
      source: 'user',
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  describe('FileSystemStore Integration', () => {
    const fsDir = path.join(testDir, 'fs-store');
    let store: FileSystemStore;

    beforeEach(async () => {
      store = new FileSystemStore({ baseDir: fsDir });
      await store.initialize();
    });

    afterEach(async () => {
      await fs.rm(fsDir, { recursive: true, force: true });
    });

    test('should handle concurrent writes', async () => {
      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(store.save(createTestMemory('user1', 'chat1', `Memory ${i}`)));
      }

      const results = await Promise.all(promises);
      expect(results).toHaveLength(10);

      const memories = await store.findByUserAndGroup('user1', 'chat1');
      expect(memories).toHaveLength(10);
    });

    test('should persist data across instances', async () => {
      await store.save(createTestMemory('user1', 'chat1', 'Persistent memory'));

      const newStore = new FileSystemStore({ baseDir: fsDir });
      const memories = await newStore.findByUser('user1');

      expect(memories).toHaveLength(1);
      expect(memories[0].content).toBe('Persistent memory');
    });
  });

  describe('SQLiteStore Integration', () => {
    const dbPath = path.join(testDir, 'test.db');
    let store: SQLiteStore;

    beforeEach(() => {
      store = new SQLiteStore({ dbPath });
    });

    afterEach(async () => {
      store.close();
      await fs.rm(dbPath, { force: true });
    });

    test('should handle concurrent operations', async () => {
      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(store.save(createTestMemory('user1', 'chat1', `Memory ${i}`)));
      }

      const results = await Promise.all(promises);
      expect(results).toHaveLength(10);

      const memories = await store.findByUserAndGroup('user1', 'chat1');
      expect(memories).toHaveLength(10);
    });

    test('should persist data across instances', async () => {
      await store.save(createTestMemory('user1', 'chat1', 'Persistent memory'));
      store.close();

      const newStore = new SQLiteStore({ dbPath });
      const memories = await newStore.findByUser('user1');

      expect(memories).toHaveLength(1);
      expect(memories[0].content).toBe('Persistent memory');

      newStore.close();
    });

    test('should handle large datasets efficiently', async () => {
      const startTime = Date.now();

      for (let i = 0; i < 100; i++) {
        await store.save(createTestMemory('user1', 'chat1', `Memory ${i}`));
      }

      const saveTime = Date.now() - startTime;
      expect(saveTime).toBeLessThan(5000); // Should complete in less than 5 seconds

      const searchStart = Date.now();
      const memories = await store.findByUser('user1');
      const searchTime = Date.now() - searchStart;

      expect(memories).toHaveLength(100);
      expect(searchTime).toBeLessThan(1000); // Search should be fast
    });
  });
});
