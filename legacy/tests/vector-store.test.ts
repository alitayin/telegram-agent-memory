import { InMemoryVectorStore } from '../../src/vector/in-memory-vector';

describe('InMemoryVectorStore', () => {
  let vectorStore: InMemoryVectorStore;

  beforeEach(() => {
    vectorStore = new InMemoryVectorStore();
  });

  describe('add and search', () => {
    it('should add and search vectors', async () => {
      const embedding1 = [1, 0, 0];
      const embedding2 = [0, 1, 0];
      const embedding3 = [0.7, 0.7, 0];

      await vectorStore.add('vec1', embedding1);
      await vectorStore.add('vec2', embedding2);
      await vectorStore.add('vec3', embedding3);

      // Search for vector similar to embedding1
      const results = await vectorStore.search([1, 0, 0], 2);

      expect(results).toHaveLength(2);
      expect(results[0].id).toBe('vec1');
      expect(results[0].score).toBeCloseTo(1.0, 5);
    });

    it('should return results sorted by similarity', async () => {
      await vectorStore.add('vec1', [1, 0, 0]);
      await vectorStore.add('vec2', [0.9, 0.1, 0]);
      await vectorStore.add('vec3', [0, 1, 0]);

      const results = await vectorStore.search([1, 0, 0], 3);

      expect(results[0].id).toBe('vec1');
      expect(results[1].id).toBe('vec2');
      expect(results[2].id).toBe('vec3');
      expect(results[0].score).toBeGreaterThan(results[1].score);
      expect(results[1].score).toBeGreaterThan(results[2].score);
    });

    it('should respect limit parameter', async () => {
      await vectorStore.add('vec1', [1, 0, 0]);
      await vectorStore.add('vec2', [0, 1, 0]);
      await vectorStore.add('vec3', [0, 0, 1]);

      const results = await vectorStore.search([1, 0, 0], 2);
      expect(results).toHaveLength(2);
    });
  });

  describe('delete', () => {
    it('should delete a vector', async () => {
      await vectorStore.add('vec1', [1, 0, 0]);
      await vectorStore.add('vec2', [0, 1, 0]);

      await vectorStore.delete('vec1');

      const results = await vectorStore.search([1, 0, 0], 10);
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('vec2');
    });
  });

  describe('update', () => {
    it('should update a vector', async () => {
      await vectorStore.add('vec1', [1, 0, 0]);
      await vectorStore.update('vec1', [0, 1, 0]);

      const results = await vectorStore.search([0, 1, 0], 1);
      expect(results[0].id).toBe('vec1');
      expect(results[0].score).toBeCloseTo(1.0, 5);
    });

    it('should throw error when updating non-existent vector', async () => {
      await expect(
        vectorStore.update('non-existent', [1, 0, 0])
      ).rejects.toThrow();
    });
  });

  describe('clear', () => {
    it('should clear all vectors', async () => {
      await vectorStore.add('vec1', [1, 0, 0]);
      await vectorStore.add('vec2', [0, 1, 0]);

      await vectorStore.clear();

      const count = await vectorStore.count();
      expect(count).toBe(0);
    });
  });

  describe('count', () => {
    it('should return correct count', async () => {
      expect(await vectorStore.count()).toBe(0);

      await vectorStore.add('vec1', [1, 0, 0]);
      expect(await vectorStore.count()).toBe(1);

      await vectorStore.add('vec2', [0, 1, 0]);
      expect(await vectorStore.count()).toBe(2);

      await vectorStore.delete('vec1');
      expect(await vectorStore.count()).toBe(1);
    });
  });

  describe('cosine similarity', () => {
    it('should calculate correct similarity for identical vectors', async () => {
      await vectorStore.add('vec1', [1, 2, 3]);

      const results = await vectorStore.search([1, 2, 3], 1);
      expect(results[0].score).toBeCloseTo(1.0, 5);
    });

    it('should calculate correct similarity for orthogonal vectors', async () => {
      await vectorStore.add('vec1', [1, 0, 0]);

      const results = await vectorStore.search([0, 1, 0], 1);
      expect(results[0].score).toBeCloseTo(0.0, 5);
    });

    it('should calculate correct similarity for opposite vectors', async () => {
      await vectorStore.add('vec1', [1, 0, 0]);

      const results = await vectorStore.search([-1, 0, 0], 1);
      expect(results[0].score).toBeCloseTo(-1.0, 5);
    });
  });
});
