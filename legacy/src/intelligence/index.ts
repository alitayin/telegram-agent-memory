/**
 * Curated intelligence exports.
 * Internal pipeline components remain importable by file path when needed,
 * but are not promoted through this barrel.
 */

export { IntelligentMemoryManager } from './IntelligentMemoryManager';
export type {
  IntelligentMemoryManagerConfig,
  MemorySearchOptions,
  AddMemoryOptions,
  BuildContextResult,
  SearchResult,
  IntelligentVectorStore,
  IntelligentVectorSearchResult,
} from './manager-types';
export { OpenAIProvider } from './OpenAIProvider';
export type {
  LLMProvider,
  LLMOptions,
  ExtractedFact,
  ExtractionResult,
  Conflict,
  Resolution,
} from './types';
