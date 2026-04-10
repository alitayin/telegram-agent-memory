import OpenAI from 'openai';
import type { StoredMemoryFact } from './file-memory';

export interface TelegramEmbeddingProvider {
  readonly model: string;
  embed(texts: string[]): Promise<number[][]>;
}

export interface StoredLocalIndexEntry {
  factId: string;
  kind: 'profile' | 'daily';
  path: string;
  updatedAt: string;
  summary: string;
  content: string;
  category: string;
  tags: string[];
  importance: number;
  embedding: number[];
}

export interface StoredLocalIndex {
  version: 1;
  model: string;
  updatedAt: string;
  entries: StoredLocalIndexEntry[];
}

const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';
const DEFAULT_LOCAL_DIMENSIONS = 64;

function embedTextLocally(text: string, dimensions: number): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 1);

  if (tokens.length === 0) {
    return vector;
  }

  for (const token of tokens) {
    let hash = 0;
    for (let index = 0; index < token.length; index += 1) {
      hash = (hash * 31 + token.charCodeAt(index)) >>> 0;
    }
    vector[hash % dimensions] += 1;
  }

  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    return vector;
  }

  return vector.map((value) => value / norm);
}

export class LocalEmbeddingProvider implements TelegramEmbeddingProvider {
  readonly model: string;
  private readonly dimensions: number;

  constructor(config: { dimensions?: number; model?: string } = {}) {
    this.dimensions = config.dimensions ?? DEFAULT_LOCAL_DIMENSIONS;
    this.model = config.model ?? `local-hash-${this.dimensions}`;
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => embedTextLocally(text, this.dimensions));
  }
}

export class OpenAIEmbeddingProvider implements TelegramEmbeddingProvider {
  readonly model: string;
  private readonly client: OpenAI;

  constructor(config: {
    apiKey: string;
    baseURL?: string;
    model?: string;
    headers?: Record<string, string>;
  }) {
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      defaultHeaders: config.headers,
    });
    this.model = config.model?.trim() || DEFAULT_EMBEDDING_MODEL;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const response = await this.client.embeddings.create({
      model: this.model,
      input: texts,
    });

    return response.data
      .slice()
      .sort((left, right) => left.index - right.index)
      .map((item) => item.embedding);
  }
}

export function buildEmbeddingInput(
  fact: Pick<StoredMemoryFact, 'summary' | 'content' | 'category' | 'tags'>,
): string {
  return [
    fact.summary.trim(),
    fact.content.trim(),
    fact.category.trim(),
    fact.tags.join(' ').trim(),
  ]
    .filter(Boolean)
    .join('\n');
}

export function cosineSimilarity(left: number[], right: number[]): number {
  if (left.length === 0 || right.length === 0 || left.length !== right.length) {
    return 0;
  }

  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;

  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] * left[index];
    rightNorm += right[index] * right[index];
  }

  if (leftNorm === 0 || rightNorm === 0) {
    return 0;
  }

  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export function tokenizeQuery(query: string): string[] {
  return Array.from(
    new Set(
      query
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .map((token) => token.trim())
        .filter((token) => token.length > 1),
    ),
  );
}

export function scoreIndexedEntry(params: {
  entry: StoredLocalIndexEntry;
  query: string;
  queryTokens: string[];
  queryEmbedding?: number[] | null;
  now: Date;
}): number {
  const haystack = [
    params.entry.summary,
    params.entry.content,
    params.entry.category,
    params.entry.tags.join(' '),
  ]
    .join('\n')
    .toLowerCase();

  const lexicalMatches = params.queryTokens.filter((token) => haystack.includes(token)).length;
  const lexicalScore =
    params.queryTokens.length === 0 ? 0 : lexicalMatches / params.queryTokens.length;
  const exactPhraseBoost = haystack.includes(params.query.trim().toLowerCase()) ? 0.12 : 0;
  const embeddingScore = params.queryEmbedding
    ? Math.max(0, cosineSimilarity(params.queryEmbedding, params.entry.embedding))
    : 0;
  const ageDays = Math.max(
    0,
    (params.now.getTime() - new Date(params.entry.updatedAt).getTime()) / (24 * 60 * 60 * 1000),
  );
  const recencyScore = params.entry.kind === 'daily' ? Math.max(0, 1 - ageDays / 14) : 0.4;

  if (params.queryEmbedding) {
    return (
      embeddingScore * 0.55 +
      lexicalScore * 0.2 +
      params.entry.importance * 0.15 +
      recencyScore * 0.1 +
      exactPhraseBoost
    );
  }

  return (
    lexicalScore * 0.55 + params.entry.importance * 0.25 + recencyScore * 0.2 + exactPhraseBoost
  );
}
