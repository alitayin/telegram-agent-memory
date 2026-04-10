import { Memory, SearchOptions } from '../../src/core/types';
import {
  IntelligentVectorSearchResult,
  IntelligentVectorStore,
} from '../../src/intelligence/IntelligentMemoryManager';
import { LLMOptions, LLMProvider } from '../../src/intelligence/types';
import { MemoryStore, QueryOptions, StoreStats } from '../../src/storage/MemoryStore';
import { LocalEmbedding } from '../../src/vector/LocalEmbedding';
import { VectorEngine } from '../../src/vector/VectorEngine';
import { TelegramEmbeddingProvider } from '../../src/telegram/local-index';

export class MockLLMProvider implements LLMProvider {
  async generate(prompt: string, options?: LLMOptions): Promise<string> {
    if (prompt.includes('判断以下两个记忆是否重复') || prompt.includes('Determine whether the following two memories are duplicates')) {
      const memoryA =
        prompt.match(/记忆 A：(.+)/)?.[1]?.trim() ??
        prompt.match(/Memory A:\s*(.+)/)?.[1]?.trim() ??
        '';
      const memoryB =
        prompt.match(/记忆 B：(.+)/)?.[1]?.trim() ??
        prompt.match(/Memory B:\s*(.+)/)?.[1]?.trim() ??
        '';
      const normalizedA = memoryA.replace(/\s+/g, '');
      const normalizedB = memoryB.replace(/\s+/g, '');
      const isDuplicate = normalizedA === normalizedB;

      return JSON.stringify({
        is_duplicate: isDuplicate,
        confidence: isDuplicate ? 0.96 : 0.2,
        reason: isDuplicate ? 'Same fact content' : 'Different fact content',
      });
    }

    if (prompt.includes('判断以下两条信息是否冲突') || prompt.includes('Determine whether the following two facts conflict')) {
      const existing =
        prompt.match(/信息1（现有）:\s*(.+)/)?.[1]?.trim() ??
        prompt.match(/Existing fact:\s*(.+)/)?.[1]?.trim() ??
        '';
      const incoming =
        prompt.match(/信息2（新的）:\s*(.+)/)?.[1]?.trim() ??
        prompt.match(/Incoming fact:\s*(.+)/)?.[1]?.trim() ??
        '';
      const locationConflict =
        /Beijing|Shanghai|Guangzhou|Shenzhen|北京|上海|广州|深圳/i.test(existing) &&
        /Beijing|Shanghai|Guangzhou|Shenzhen|北京|上海|广州|深圳/i.test(incoming) &&
        existing !== incoming;

      return JSON.stringify({
        hasConflict: locationConflict,
        conflictType: locationConflict ? 'direct' : 'none',
        confidence: locationConflict ? 0.95 : 0.2,
        reason: locationConflict ? 'Location changed' : 'No conflict detected',
      });
    }

    if (options?.responseFormat === 'json_object') {
      const messageMatch = prompt.match(/User Message:\s*"([\s\S]*?)"/);
      const telegramMessageMatch = prompt.match(/message:\s*"([\s\S]*?)"/);
      const text =
        messageMatch?.[1]?.trim() ??
        telegramMessageMatch?.[1]?.trim() ??
        prompt.trim();
      const lowerText = text.toLowerCase();
      const profileFacts = text.length === 0 ? [] : [{
        kind: 'profile',
        summary: text.length > 24 ? text.slice(0, 24) : text,
        content: text,
        category:
          lowerText.includes('coffee') || text.includes('咖啡')
            ? 'beverage'
            : lowerText.includes('beijing') || lowerText.includes('shanghai') || text.includes('北京') || text.includes('上海')
              ? 'location'
              : lowerText.includes('work') || text.includes('工作')
                ? 'work'
                : 'other',
        importance: 0.8,
        confidence: 0.95,
        tags: lowerText.includes('coffee') || text.includes('咖啡') ? ['coffee'] : [],
      }];
      const facts = text.length === 0 ? [] : [{
        type:
          lowerText.includes('like') || text.includes('喜欢')
            ? 'preference'
            : lowerText.includes('work') || lowerText.includes('live') || text.includes('工作') || text.includes('住')
              ? 'fact'
              : 'fact',
        content: text,
        category:
          lowerText.includes('coffee') || text.includes('咖啡')
            ? 'beverage'
            : lowerText.includes('beijing') || lowerText.includes('shanghai') || text.includes('北京') || text.includes('上海')
              ? 'location'
              : lowerText.includes('work') || text.includes('工作')
                ? 'work'
                : 'other',
        importance: 0.8,
        confidence: 0.95,
      }];
      return JSON.stringify({
        should_store: facts.length > 0,
        profile_facts: profileFacts,
        daily_facts: lowerText.includes('today') || lowerText.includes('yesterday') || text.includes('今天') || text.includes('昨天') ? profileFacts.map((fact) => ({
          ...fact,
          kind: 'daily',
        })) : [],
        facts,
      });
    }

    return JSON.stringify({
      is_duplicate: false,
      confidence: 0.2,
      reasoning: 'Mock response',
    });
  }
}

export class MockTelegramEmbeddingProvider implements TelegramEmbeddingProvider {
  readonly model = 'mock-embedding-1';
  private readonly engine = new LocalEmbedding({ dimensions: 32 });

  async embed(texts: string[]): Promise<number[][]> {
    return this.engine.embedBatch(texts);
  }
}

export class TestMemoryStore implements MemoryStore {
  private memories = new Map<string, Memory>();

  async save(memory: Memory): Promise<Memory> {
    this.memories.set(memory.id, { ...memory });
    return { ...memory };
  }

  async findById(id: string): Promise<Memory | null> {
    return this.memories.get(id) ?? null;
  }

  async findByUser(userId: string, options?: QueryOptions): Promise<Memory[]> {
    let results = Array.from(this.memories.values()).filter(
      (memory) => memory.metadata.userId === userId
    );
    return this.applyQueryOptions(results, options);
  }

  async findByUserAndGroup(
    userId: string,
    groupId: string,
    options?: QueryOptions
  ): Promise<Memory[]> {
    let results = Array.from(this.memories.values()).filter(
      (memory) =>
        memory.metadata.userId === userId &&
        memory.metadata.chatId === groupId
    );
    return this.applyQueryOptions(results, options);
  }

  async delete(id: string): Promise<boolean> {
    return this.memories.delete(id);
  }

  async update(id: string, updates: Partial<Memory>): Promise<Memory> {
    const existing = this.memories.get(id);
    if (!existing) {
      throw new Error(`Memory ${id} not found`);
    }

    const updated = {
      ...existing,
      ...updates,
      metadata: {
        ...existing.metadata,
        ...(updates.metadata ?? {}),
      },
      updatedAt: new Date(),
    };
    this.memories.set(id, updated);
    return updated;
  }

  async search(options: SearchOptions): Promise<Memory[]> {
    let results = Array.from(this.memories.values());

    if (options.userId) {
      results = results.filter((memory) => memory.metadata.userId === options.userId);
    }
    if (options.chatId) {
      results = results.filter((memory) => memory.metadata.chatId === options.chatId);
    }
    if (options.minImportance !== undefined) {
      results = results.filter(
        (memory) => (memory.metadata.importance ?? 0) >= options.minImportance!
      );
    }
    if (options.category) {
      results = results.filter((memory) => memory.metadata.category === options.category);
    }
    if (options.tags?.length) {
      results = results.filter((memory) =>
        options.tags!.some((tag) => memory.metadata.tags?.includes(tag))
      );
    }

    return this.applySearchOptions(results, options);
  }

  async clear(userId?: string): Promise<void> {
    if (!userId) {
      this.memories.clear();
      return;
    }

    for (const [id, memory] of this.memories.entries()) {
      if (memory.metadata.userId === userId) {
        this.memories.delete(id);
      }
    }
  }

  async getStats(userId?: string): Promise<StoreStats> {
    const memories = userId
      ? Array.from(this.memories.values()).filter((memory) => memory.metadata.userId === userId)
      : Array.from(this.memories.values());
    const users = new Set(memories.map((memory) => memory.metadata.userId));
    const groups = new Set(memories.map((memory) => memory.metadata.chatId));

    return {
      totalMemories: memories.length,
      totalUsers: users.size,
      totalGroups: groups.size,
      oldestMemory: memories[0]?.createdAt,
      newestMemory: memories[memories.length - 1]?.createdAt,
      averageMemoriesPerUser: users.size === 0 ? 0 : memories.length / users.size,
    };
  }

  async findByImportance(minImportance: number, options?: QueryOptions): Promise<Memory[]> {
    const results = Array.from(this.memories.values()).filter(
      (memory) => (memory.metadata.importance ?? 0) >= minImportance
    );
    return this.applyQueryOptions(results, options);
  }

  async findExpired(options?: QueryOptions): Promise<Memory[]> {
    const now = Date.now();
    const results = Array.from(this.memories.values()).filter(
      (memory) => memory.expiresAt && memory.expiresAt.getTime() < now
    );
    return this.applyQueryOptions(results, options);
  }

  async findByLevel(level: string, options?: QueryOptions): Promise<Memory[]> {
    const results = Array.from(this.memories.values()).filter(
      (memory) => memory.level === level
    );
    return this.applyQueryOptions(results, options);
  }

  async findByCategory(category: string, options?: QueryOptions): Promise<Memory[]> {
    const results = Array.from(this.memories.values()).filter(
      (memory) => memory.metadata.category === category
    );
    return this.applyQueryOptions(results, options);
  }

  async bulkUpdate(updates: Array<{ id: string; updates: Partial<Memory> }>): Promise<number> {
    let count = 0;
    for (const update of updates) {
      try {
        await this.update(update.id, update.updates);
        count++;
      } catch {
        // ignore missing records in tests
      }
    }
    return count;
  }

  async bulkDelete(ids: string[]): Promise<number> {
    let count = 0;
    for (const id of ids) {
      if (await this.delete(id)) {
        count++;
      }
    }
    return count;
  }

  async beginTransaction(): Promise<void> {}
  async commit(): Promise<void> {}
  async rollback(): Promise<void> {}

  async getAll(): Promise<Memory[]> {
    return Array.from(this.memories.values());
  }

  size(): number {
    return this.memories.size;
  }

  private applyQueryOptions(memories: Memory[], options?: QueryOptions): Memory[] {
    let results = [...memories];

    if (options?.minImportance !== undefined) {
      results = results.filter(
        (memory) => (memory.metadata.importance ?? 0) >= options.minImportance!
      );
    }
    if (options?.startDate) {
      results = results.filter((memory) => memory.createdAt >= options.startDate!);
    }
    if (options?.endDate) {
      results = results.filter((memory) => memory.createdAt <= options.endDate!);
    }

    return this.sortAndSlice(results, options?.sortBy, options?.sortOrder, options?.offset, options?.limit);
  }

  private applySearchOptions(memories: Memory[], options: SearchOptions): Memory[] {
    return this.sortAndSlice(memories, options.sortBy as QueryOptions['sortBy'], options.sortOrder, options.offset, options.limit);
  }

  private sortAndSlice(
    memories: Memory[],
    sortBy: QueryOptions['sortBy'] = 'createdAt',
    sortOrder: QueryOptions['sortOrder'] = 'desc',
    offset = 0,
    limit = memories.length
  ): Memory[] {
    const results = [...memories];
    results.sort((a, b) => {
      const aValue = (a as any)[sortBy] ?? (a.metadata as any)[sortBy] ?? 0;
      const bValue = (b as any)[sortBy] ?? (b.metadata as any)[sortBy] ?? 0;
      const aComparable = aValue instanceof Date ? aValue.getTime() : Number(aValue);
      const bComparable = bValue instanceof Date ? bValue.getTime() : Number(bValue);
      return sortOrder === 'asc' ? aComparable - bComparable : bComparable - aComparable;
    });

    return results.slice(offset, offset + limit);
  }
}

export class InMemoryIntelligentVectorStore implements IntelligentVectorStore {
  private readonly embeddings = new Map<string, Memory>();

  constructor(private readonly vectorEngine: VectorEngine) {}

  async save(memory: Memory): Promise<Memory> {
    this.embeddings.set(memory.id, { ...memory });
    return memory;
  }

  async searchByVector(
    vector: number[],
    options: { userId?: string; chatId?: string; limit?: number; minImportance?: number }
  ): Promise<IntelligentVectorSearchResult[]> {
    const results: IntelligentVectorSearchResult[] = [];

    for (const memory of this.embeddings.values()) {
      if (options.userId && memory.metadata.userId !== options.userId) {
        continue;
      }
      if (options.chatId && memory.metadata.chatId !== options.chatId) {
        continue;
      }
      if (
        options.minImportance !== undefined &&
        (memory.metadata.importance ?? 0) < options.minImportance
      ) {
        continue;
      }

      results.push({
        memory,
        score: this.vectorEngine.similarity(vector, memory.embedding ?? []),
      });
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, options.limit ?? 10);
  }

  async delete(id: string): Promise<void> {
    this.embeddings.delete(id);
  }

  async clear(): Promise<void> {
    this.embeddings.clear();
  }
}

export function createIntelligentMemoryTestDeps(): {
  llm: MockLLMProvider;
  vectorEngine: VectorEngine;
  metadataStore: TestMemoryStore;
  vectorStore: InMemoryIntelligentVectorStore;
} {
  const llm = new MockLLMProvider();
  const vectorEngine = new LocalEmbedding({ dimensions: 128 });
  const metadataStore = new TestMemoryStore();
  const vectorStore = new InMemoryIntelligentVectorStore(vectorEngine);

  return { llm, vectorEngine, metadataStore, vectorStore };
}
