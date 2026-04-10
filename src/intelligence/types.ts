import type { MemoryLogger } from './logger';

export interface LLMProvider {
  generate(prompt: string, options?: LLMOptions): Promise<string>;
}

export interface LLMOptions {
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json_object';
  model?: string;
}

export interface FactExtractorConfig {
  llm?: LLMProvider;
  mockMode?: boolean;
  language?: string;
  minImportance?: number;
  enableBatch?: boolean;
  logger?: MemoryLogger;
}
