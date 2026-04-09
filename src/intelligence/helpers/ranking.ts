import { Memory } from '../../core/types';
import { VectorEngine } from '../../vector/VectorEngine';
import type {
  MemorySearchOptions,
  IntelligentVectorSearchResult,
  SearchResult,
} from '../manager-types';

export function normalizeVectorResults(
  vectorEngine: VectorEngine,
  queryEmbedding: number[],
  vectorResults: Array<Memory | IntelligentVectorSearchResult>
): SearchResult[] {
  return vectorResults.map((result) => {
    const memory = isVectorSearchResult(result) ? result.memory : result;
    const score = isVectorSearchResult(result)
      ? result.score
      : computeSimilarityScore(vectorEngine, queryEmbedding, memory.embedding);

    return {
      memory,
      score,
      source: 'vector',
    };
  });
}

export function rankResult(result: SearchResult): number {
  const importance = result.memory.metadata.importance ?? result.memory.importance ?? 0.5;
  const ageHours = Math.max(
    0,
    (Date.now() - result.memory.updatedAt.getTime()) / (1000 * 60 * 60)
  );
  const recencyBoost = 1 / (1 + ageHours / 24);

  return (result.score * 0.7) + (importance * 0.2) + (recencyBoost * 0.1);
}

export function matchesSearchOptions(memory: Memory, options: MemorySearchOptions): boolean {
  if (options.userId && memory.metadata.userId !== options.userId) {
    return false;
  }

  if (options.sessionId && memory.metadata.chatId !== options.sessionId) {
    return false;
  }

  if (options.minImportance !== undefined) {
    const importance = memory.metadata.importance ?? memory.importance ?? 0;
    if (importance < options.minImportance) {
      return false;
    }
  }

  if (options.factTypes && options.factTypes.length > 0) {
    const factType = memory.metadata.factType as string | undefined;
    if (!factType || !options.factTypes.includes(factType)) {
      return false;
    }
  }

  if (options.dateRange) {
    const timestamp = memory.metadata.timestamp ?? memory.createdAt;
    if (timestamp < options.dateRange.start || timestamp > options.dateRange.end) {
      return false;
    }
  }

  return true;
}

function computeSimilarityScore(
  vectorEngine: VectorEngine,
  queryEmbedding: number[],
  memoryEmbedding?: number[]
): number {
  if (!memoryEmbedding || memoryEmbedding.length === 0) {
    return 0;
  }

  return vectorEngine.similarity(queryEmbedding, memoryEmbedding);
}

function isVectorSearchResult(
  result: Memory | IntelligentVectorSearchResult
): result is IntelligentVectorSearchResult {
  return 'memory' in result && 'score' in result;
}
