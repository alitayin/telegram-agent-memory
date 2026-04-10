/**
 * Simple in-memory vector store for development
 */
export class InMemoryVectorStore {
  private vectors: Map<string, { embedding: number[]; metadata?: any }> = new Map();

  /**
   * Add a vector with ID
   */
  async add(id: string, embedding: number[], metadata?: any): Promise<void> {
    this.vectors.set(id, { embedding, metadata });
  }

  /**
   * Search for similar vectors using cosine similarity
   */
  async search(query: number[], limit: number): Promise<Array<{ id: string; score: number }>> {
    const results: Array<{ id: string; score: number }> = [];

    for (const [id, { embedding }] of this.vectors.entries()) {
      const score = this.cosineSimilarity(query, embedding);
      results.push({ id, score });
    }

    // Sort by score descending
    results.sort((a, b) => b.score - a.score);

    return results.slice(0, limit);
  }

  /**
   * Delete a vector by ID
   */
  async delete(id: string): Promise<void> {
    this.vectors.delete(id);
  }

  /**
   * Update a vector
   */
  async update(id: string, embedding: number[], metadata?: any): Promise<void> {
    if (!this.vectors.has(id)) {
      throw new Error(`Vector with id ${id} not found`);
    }
    this.vectors.set(id, { embedding, metadata });
  }

  /**
   * Clear all vectors
   */
  async clear(): Promise<void> {
    this.vectors.clear();
  }

  /**
   * Get vector count
   */
  async count(): Promise<number> {
    return this.vectors.size;
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Vectors must have the same length');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const denominator = Math.sqrt(normA) * Math.sqrt(normB);

    if (denominator === 0) {
      return 0;
    }

    return dotProduct / denominator;
  }
}
