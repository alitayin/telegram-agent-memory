import { Memory, SearchOptions, ExtractedFact, MemoryLevel } from '../core/types';
import { v4 as uuidv4 } from 'uuid';

type TransactionState = 'idle' | 'active';

/**
 * In-memory storage adapter for development and testing
 */
export class InMemoryStorage {
  private memories: Map<string, Memory> = new Map();
  private transactionState: TransactionState = 'idle';

  /**
   * Save a memory
   */
  async save(memory: Memory): Promise<void> {
    const toStore = this.prepareMemoryForStore(memory);
    this.memories.set(toStore.id, toStore);
  }

  /**
   * Get a memory by ID
   */
  async get(id: string): Promise<Memory | null> {
    const memory = this.memories.get(id);
    return memory ? { ...memory } : null;
  }

  /**
   * Update a memory
   */
  async update(id: string, updates: Partial<Memory>): Promise<void> {
    const existing = this.memories.get(id);
    if (!existing) {
      throw new Error(`Memory with id ${id} not found`);
    }

    const merged: Memory = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
      extractedFacts: this.mergeFacts(existing.extractedFacts, updates.extractedFacts),
    };

    this.memories.set(id, this.prepareMemoryForStore(merged));
  }

  /**
   * Delete a memory
   */
  async delete(id: string): Promise<void> {
    this.memories.delete(id);
  }

  /**
   * Search memories with filters
   */
  async search(options: SearchOptions): Promise<Memory[]> {
    let results = Array.from(this.memories.values());

    if (options.userId) {
      results = results.filter(m => m.metadata.userId === options.userId);
    }
    if (options.chatId) {
      results = results.filter(m => m.metadata.chatId === options.chatId);
    }
    if (options.tags && options.tags.length > 0) {
      results = results.filter(m =>
        m.metadata.tags?.some(tag => options.tags!.includes(tag))
      );
    }
    if (options.category) {
      results = results.filter(m => m.metadata.category === options.category);
    }
    if (options.startDate) {
      results = results.filter(m => m.metadata.timestamp >= options.startDate!);
    }
    if (options.endDate) {
      results = results.filter(m => m.metadata.timestamp <= options.endDate!);
    }
    if (options.minImportance !== undefined) {
      results = results.filter(m =>
        (m.metadata.importance ?? 0) >= options.minImportance!
      );
    }

    const sortBy = options.sortBy || 'timestamp';
    const sortOrder = options.sortOrder || 'desc';

    results.sort((a, b) => {
      let comparison = 0;
      switch (sortBy) {
        case 'timestamp':
          comparison = a.metadata.timestamp.getTime() - b.metadata.timestamp.getTime();
          break;
        case 'importance':
          comparison = (a.metadata.importance ?? 0) - (b.metadata.importance ?? 0);
          break;
        case 'accessCount':
          comparison = (a.accessCount ?? 0) - (b.accessCount ?? 0);
          break;
      }
      return sortOrder === 'asc' ? comparison : -comparison;
    });

    const offset = options.offset || 0;
    const limit = options.limit || 10;

    return results.slice(offset, offset + limit);
  }

  /**
   * Clear all memories or memories for a specific user
   */
  async clear(userId?: string): Promise<void> {
    if (userId) {
      for (const [id, memory] of this.memories.entries()) {
        if (memory.metadata.userId === userId) {
          this.memories.delete(id);
        }
      }
    } else {
      this.memories.clear();
    }
  }

  /**
   * Get total count of memories
   */
  async count(userId?: string): Promise<number> {
    if (userId) {
      return Array.from(this.memories.values())
        .filter(m => m.metadata.userId === userId)
        .length;
    }
    return this.memories.size;
  }

  /**
   * Find memories by importance threshold
   */
  async findByImportance(minImportance: number, userId?: string): Promise<Memory[]> {
    return Array.from(this.memories.values()).filter(m => {
      const meetsImportance = (m.metadata.importance ?? m.importance ?? 0) >= minImportance;
      const matchesUser = userId ? m.metadata.userId === userId : true;
      return meetsImportance && matchesUser;
    });
  }

  /**
   * Find expired memories
   */
  async findExpired(before?: Date): Promise<Memory[]> {
    const threshold = before || new Date();
    return Array.from(this.memories.values()).filter(m =>
      m.expiresAt ? m.expiresAt <= threshold : false
    );
  }

  /**
   * Find memories by level
   */
  async findByLevel(level: MemoryLevel): Promise<Memory[]> {
    return Array.from(this.memories.values()).filter(m => m.level === level);
  }

  /**
   * Find memories by category
   */
  async findByCategory(category: string): Promise<Memory[]> {
    return Array.from(this.memories.values()).filter(
      m => m.metadata.category === category
    );
  }

  /**
   * Bulk update memories
   */
  async bulkUpdate(updates: Array<{ id: string; updates: Partial<Memory> }>): Promise<number> {
    let count = 0;
    for (const entry of updates) {
      const existing = this.memories.get(entry.id);
      if (!existing) continue;

      this.memories.set(
        entry.id,
        this.prepareMemoryForStore({
          ...existing,
          ...entry.updates,
          updatedAt: new Date(),
          extractedFacts: this.mergeFacts(existing.extractedFacts, entry.updates.extractedFacts),
        })
      );
      count++;
    }
    return count;
  }

  /**
   * Bulk delete memories
   */
  async bulkDelete(ids: string[]): Promise<number> {
    let removed = 0;
    for (const id of ids) {
      if (this.memories.delete(id)) {
        removed++;
      }
    }
    return removed;
  }

  /**
   * Transaction helpers (no-op)
   */
  async beginTransaction(): Promise<void> {
    this.transactionState = 'active';
  }
  async commit(): Promise<void> {
    this.transactionState = 'idle';
  }
  async rollback(): Promise<void> {
    this.transactionState = 'idle';
  }

  private mergeFacts(
    existing?: ExtractedFact[],
    incoming?: ExtractedFact[]
  ): ExtractedFact[] | undefined {
    if (!existing && !incoming) {
      return undefined;
    }
    const merged = [...(existing ?? [])];
    if (incoming) {
      merged.push(
        ...incoming.map(f => ({
          ...f,
          text: f.text ?? f.content,
        }))
      );
    }
    return merged;
  }

  private prepareMemoryForStore(memory: Memory): Memory {
    const normalizedFacts = memory.extractedFacts?.map(f => ({
      ...f,
      text: f.text ?? f.content,
    }));

    return {
      ...memory,
      id: memory.id || uuidv4(),
      metadata: {
        ...memory.metadata,
        timestamp: memory.metadata.timestamp || new Date(),
      },
      createdAt: memory.createdAt || new Date(),
      updatedAt: memory.updatedAt || new Date(),
      extractedFacts: normalizedFacts,
    };
  }
}
