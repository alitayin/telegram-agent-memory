import { IntelligentMemoryManager } from '../intelligence/IntelligentMemoryManager';
import type {
  AddMemoryOptions,
  BuildContextResult,
  IntelligentMemoryManagerConfig,
  MemorySearchOptions,
  Message,
  SearchResult,
} from '../intelligence/manager-types';
import { OpenAIProvider } from '../intelligence/OpenAIProvider';
import { OpenAIEmbedding } from '../vector/OpenAIEmbedding';
import { SQLiteStore } from '../storage/SQLiteStore';
import { QdrantStore, QdrantStoreConfig } from '../storage/QdrantStore';
import { Neo4jConfig, Neo4jStore } from '../storage/Neo4jStore';
import { Memory } from '../core/types';
import type { MemoryLogger } from '../intelligence/logger';

export interface TelegramActor {
  userId: string;
  groupId: string;
  username?: string;
  metadata?: Record<string, any>;
}

export interface TelegramRecallOptions {
  userId: string;
  groupId?: string;
  limit?: number;
  minImportance?: number;
  factTypes?: string[];
  includeGraph?: boolean;
}

export interface TelegramPromptContextOptions extends TelegramRecallOptions {}

export interface TelegramMemoryOpenAIConfig {
  apiKey: string;
  llmModel?: string;
  embeddingModel?: string;
  baseURL?: string;
}

export interface TelegramMemorySQLiteConfig {
  path?: string;
}

export interface TelegramMemoryQdrantConfig {
  url: string;
  apiKey?: string;
  collectionName?: string;
  vectorSize?: number;
  distance?: QdrantStoreConfig['distance'];
  timeout?: number;
}

export interface TelegramMemoryConfig {
  openai: TelegramMemoryOpenAIConfig;
  qdrant: TelegramMemoryQdrantConfig;
  sqlite?: TelegramMemorySQLiteConfig;
  neo4j?: Neo4jConfig;
  autoCleanup?: boolean;
  cleanupInterval?: number;
  healthCheck?: {
    verifyQdrantOnStartup?: boolean;
    verifyNeo4jOnStartup?: boolean;
  };
}

export interface TelegramMemoryConfigValidationIssue {
  field: string;
  message: string;
}

export interface TelegramMemoryFromEnvOptions {
  env?: NodeJS.ProcessEnv;
}

export interface TelegramMemoryDependencies {
  manager?: IntelligentMemoryManager;
  llm?: IntelligentMemoryManagerConfig['llm'];
  vectorEngine?: IntelligentMemoryManagerConfig['vectorEngine'];
  metadataStore?: IntelligentMemoryManagerConfig['metadataStore'];
  vectorStore?: IntelligentMemoryManagerConfig['vectorStore'];
  graphStore?: IntelligentMemoryManagerConfig['graphStore'];
  logger?: TelegramMemoryLogger;
}

export type TelegramMemoryLogger = MemoryLogger;

export interface TelegramMemoryHealthReport {
  ok: boolean;
  checks: Array<{
    name: 'qdrant' | 'neo4j';
    ok: boolean;
    message?: string;
  }>;
}

export interface TelegramMemoryPreflightCheck {
  name: 'config' | 'metadata' | 'qdrant' | 'neo4j';
  ok: boolean;
  fatal: boolean;
  message?: string;
  details?: Record<string, unknown>;
}

export interface TelegramMemoryPreflightReport {
  ok: boolean;
  checks: TelegramMemoryPreflightCheck[];
}

export class TelegramMemoryConfigError extends Error {
  readonly issues: TelegramMemoryConfigValidationIssue[];

  constructor(message: string, issues: TelegramMemoryConfigValidationIssue[]) {
    super(message);
    this.name = 'TelegramMemoryConfigError';
    this.issues = issues;
  }
}

export class TelegramMemory {
  constructor(
    private readonly manager: IntelligentMemoryManager,
    private readonly logger?: TelegramMemoryLogger,
    private readonly healthDependencies?: {
      metadataStore?: IntelligentMemoryManagerConfig['metadataStore'];
      vectorStore?: IntelligentMemoryManagerConfig['vectorStore'];
      graphStore?: IntelligentMemoryManagerConfig['graphStore'];
      config?: TelegramMemoryConfig;
    }
  ) {}

  async rememberTelegramMessage(
    message: string | Message | Message[],
    actor: TelegramActor,
    options: Omit<AddMemoryOptions, 'userId' | 'sessionId' | 'metadata'> = {}
  ) {
    return this.manager.add(message, {
      ...options,
      userId: actor.userId,
      sessionId: actor.groupId,
      metadata: {
        telegram: {
          username: actor.username,
        },
        ...actor.metadata,
      },
    });
  }

  async recall(query: string, options: TelegramRecallOptions): Promise<SearchResult[]> {
    return this.manager.search(query, this.toMemorySearchOptions(options));
  }

  async buildPromptContext(
    query: string,
    options: TelegramPromptContextOptions
  ): Promise<BuildContextResult> {
    return this.manager.buildContext(query, this.toMemorySearchOptions(options));
  }

  async getUserMemoryStats(userId: string) {
    return this.manager.getStats(userId);
  }

  async getMemory(memoryId: string): Promise<Memory | null> {
    return this.manager.get(memoryId);
  }

  async updateMemory(memoryId: string, updates: Partial<Memory>) {
    return this.manager.update(memoryId, updates);
  }

  async deleteMemory(memoryId: string) {
    return this.manager.delete(memoryId);
  }

  async getMemoryHistory(memoryId: string) {
    return this.manager.getHistory(memoryId);
  }

  async checkHealth(): Promise<TelegramMemoryHealthReport> {
    const checks: TelegramMemoryHealthReport['checks'] = [];

    if (this.healthDependencies?.vectorStore instanceof QdrantStore) {
      try {
        await this.healthDependencies.vectorStore.initialize();
        checks.push({ name: 'qdrant', ok: true });
      } catch (error) {
        checks.push({
          name: 'qdrant',
          ok: false,
          message: formatErrorMessage(error),
        });
      }
    }

    if (this.healthDependencies?.graphStore instanceof Neo4jStore) {
      const ok = await this.healthDependencies.graphStore.verifyConnectivity();
      checks.push({
        name: 'neo4j',
        ok,
        message: ok ? undefined : 'Neo4j connectivity check failed.',
      });
    }

    return {
      ok: checks.every((check) => check.ok),
      checks,
    };
  }

  async preflight(): Promise<TelegramMemoryPreflightReport> {
    const checks: TelegramMemoryPreflightCheck[] = [];

    const config = this.healthDependencies?.config;
    checks.push({
      name: 'config',
      ok: Boolean(config?.openai?.apiKey?.trim() && config?.qdrant?.url?.trim()),
      fatal: true,
      message: config
        ? 'TelegramMemory configuration is present.'
        : 'TelegramMemory was created without a tracked config snapshot.',
      details: config ? {
        hasOpenAIKey: Boolean(config.openai.apiKey?.trim()),
        hasQdrantUrl: Boolean(config.qdrant.url?.trim()),
        hasNeo4j: Boolean(config.neo4j),
      } : undefined,
    });

    const metadataStore = this.healthDependencies?.metadataStore;
    if (metadataStore) {
      try {
        const stats = await metadataStore.getStats();
        checks.push({
          name: 'metadata',
          ok: true,
          fatal: true,
          message: 'Metadata store is reachable.',
          details: {
            storeType: metadataStore.constructor?.name ?? 'UnknownStore',
            totalMemories: stats.totalMemories,
          },
        });
      } catch (error) {
        checks.push({
          name: 'metadata',
          ok: false,
          fatal: true,
          message: `Metadata store check failed. ${formatErrorMessage(error)}`,
          details: {
            storeType: metadataStore.constructor?.name ?? 'UnknownStore',
          },
        });
      }
    } else {
      checks.push({
        name: 'metadata',
        ok: true,
        fatal: false,
        message: 'Metadata store preflight skipped because no store diagnostics were provided.',
      });
    }

    const health = await this.checkHealth();
    const qdrantHealth = health.checks.find((check) => check.name === 'qdrant');
    if (qdrantHealth) {
      checks.push({
        name: 'qdrant',
        ok: qdrantHealth.ok,
        fatal: true,
        message: qdrantHealth.message ?? 'qdrant is reachable.',
      });
    } else {
      checks.push({
        name: 'qdrant',
        ok: true,
        fatal: false,
        message: 'Qdrant preflight skipped because vector store diagnostics are not available.',
      });
    }

    const neo4jHealth = health.checks.find((check) => check.name === 'neo4j');
    if (neo4jHealth) {
      checks.push({
        name: 'neo4j',
        ok: neo4jHealth.ok,
        fatal: false,
        message: neo4jHealth.message ?? 'neo4j is reachable.',
      });
    } else {
      checks.push({
        name: 'neo4j',
        ok: true,
        fatal: false,
        message: 'Neo4j preflight skipped because graph storage is not configured.',
      });
    }

    const report = {
      ok: checks.every((check) => check.ok || !check.fatal),
      checks,
    };
    this.logger?.info?.('TelegramMemory preflight completed.', {
      ok: report.ok,
      checks: checks.map((check) => ({
        name: check.name,
        ok: check.ok,
        fatal: check.fatal,
      })),
    });
    return report;
  }

  get rawManager(): IntelligentMemoryManager {
    return this.manager;
  }

  private toMemorySearchOptions(options: TelegramRecallOptions): MemorySearchOptions {
    return {
      userId: options.userId,
      sessionId: options.groupId,
      limit: options.limit,
      minImportance: options.minImportance,
      factTypes: options.factTypes,
      includeGraph: options.includeGraph,
    };
  }
}

export async function createTelegramMemory(
  config: TelegramMemoryConfig,
  dependencies: TelegramMemoryDependencies = {}
): Promise<TelegramMemory> {
  const logger = dependencies.logger;
  if (dependencies.manager) {
    logger?.debug?.('Using injected IntelligentMemoryManager for TelegramMemory.');
    return new TelegramMemory(dependencies.manager, logger, {
      metadataStore: dependencies.metadataStore,
      vectorStore: dependencies.vectorStore,
      graphStore: dependencies.graphStore,
      config,
    });
  }

  assertValidTelegramMemoryConfig(config);
  logger?.debug?.('TelegramMemory configuration validated.');

  const llm = dependencies.llm ?? new OpenAIProvider({
    apiKey: config.openai.apiKey,
    model: config.openai.llmModel,
    baseURL: config.openai.baseURL,
    logger,
  });

  const vectorEngine = dependencies.vectorEngine ?? new OpenAIEmbedding({
    apiKey: config.openai.apiKey,
    model: config.openai.embeddingModel,
    baseURL: config.openai.baseURL,
  });

  const metadataStore = dependencies.metadataStore ?? new SQLiteStore({
    dbPath: config.sqlite?.path ?? './data/telegram-memory.db',
  });

  const vectorStore = dependencies.vectorStore ?? new QdrantStore({
    url: config.qdrant.url,
    apiKey: config.qdrant.apiKey,
    collectionName: config.qdrant.collectionName ?? 'telegram_memories',
    vectorSize: config.qdrant.vectorSize ?? 1536,
    distance: config.qdrant.distance ?? 'Cosine',
    timeout: config.qdrant.timeout,
    logger,
  });

  if (vectorStore instanceof QdrantStore) {
    try {
      logger?.info?.('Initializing Qdrant for TelegramMemory.', {
        collectionName: config.qdrant.collectionName ?? 'telegram_memories',
        url: config.qdrant.url,
      });
      await vectorStore.initialize();
    } catch (error) {
      logger?.error?.('Qdrant initialization failed for TelegramMemory.', {
        error: formatErrorMessage(error),
      });
      throw new Error(
        `Failed to initialize Qdrant for TelegramMemory. Check qdrant.url, qdrant.apiKey, and collection access. ${formatErrorMessage(error)}`
      );
    }
  }

  const graphStore = dependencies.graphStore ?? (
    config.neo4j ? new Neo4jStore(config.neo4j) : undefined
  );

  if (config.healthCheck?.verifyNeo4jOnStartup && graphStore instanceof Neo4jStore) {
    logger?.info?.('Running Neo4j startup health check.');
    const ok = await graphStore.verifyConnectivity();
    if (!ok) {
      logger?.error?.('Neo4j startup health check failed.');
      throw new Error(
        'Failed to verify Neo4j for TelegramMemory. Check neo4j.uri, neo4j.username, and neo4j.password.'
      );
    }
  }

  const manager = new IntelligentMemoryManager({
    llm,
    vectorEngine,
    metadataStore,
    vectorStore,
    graphStore,
    logger,
    autoCleanup: config.autoCleanup,
    cleanupInterval: config.cleanupInterval,
  });

  const telegramMemory = new TelegramMemory(manager, logger, {
    metadataStore,
    vectorStore,
    graphStore,
    config,
  });

  if (config.healthCheck?.verifyQdrantOnStartup) {
    logger?.info?.('Running TelegramMemory startup health check.');
    const health = await telegramMemory.checkHealth();
    const failed = health.checks.find((check) => !check.ok && check.name === 'qdrant');
    if (failed) {
      logger?.error?.('TelegramMemory startup health check failed.', {
        check: failed.name,
        message: failed.message,
      });
      throw new Error(
        `Failed startup health check for qdrant. ${failed.message ?? 'Unknown Qdrant error.'}`
      );
    }
  }

  logger?.info?.('TelegramMemory initialized successfully.');
  return telegramMemory;
}

export function validateTelegramMemoryConfig(
  config: TelegramMemoryConfig
): TelegramMemoryConfigValidationIssue[] {
  const issues: TelegramMemoryConfigValidationIssue[] = [];

  if (!config.openai?.apiKey?.trim()) {
    issues.push({
      field: 'openai.apiKey',
      message: 'OpenAI API key is required.',
    });
  }

  if (!config.qdrant?.url?.trim()) {
    issues.push({
      field: 'qdrant.url',
      message: 'Qdrant URL is required.',
    });
  }

  if (config.qdrant?.vectorSize !== undefined && config.qdrant.vectorSize <= 0) {
    issues.push({
      field: 'qdrant.vectorSize',
      message: 'Qdrant vectorSize must be greater than 0.',
    });
  }

  if (config.cleanupInterval !== undefined && config.cleanupInterval <= 0) {
    issues.push({
      field: 'cleanupInterval',
      message: 'cleanupInterval must be greater than 0.',
    });
  }

  if (config.neo4j) {
    if (!config.neo4j.uri?.trim()) {
      issues.push({
        field: 'neo4j.uri',
        message: 'Neo4j URI is required when neo4j is configured.',
      });
    }
    if (!config.neo4j.username?.trim()) {
      issues.push({
        field: 'neo4j.username',
        message: 'Neo4j username is required when neo4j is configured.',
      });
    }
    if (!config.neo4j.password?.trim()) {
      issues.push({
        field: 'neo4j.password',
        message: 'Neo4j password is required when neo4j is configured.',
      });
    }
  }

  return issues;
}

export function assertValidTelegramMemoryConfig(config: TelegramMemoryConfig): void {
  const issues = validateTelegramMemoryConfig(config);
  if (issues.length === 0) {
    return;
  }

  const message = [
    'Invalid TelegramMemory configuration:',
    ...issues.map((issue) => `- ${issue.field}: ${issue.message}`),
  ].join('\n');

  throw new TelegramMemoryConfigError(message, issues);
}

export function telegramMemoryConfigFromEnv(
  options: TelegramMemoryFromEnvOptions = {}
): TelegramMemoryConfig {
  const env = options.env ?? process.env;

  const hasNeo4jField = [
    env.NEO4J_URI,
    env.NEO4J_USERNAME,
    env.NEO4J_PASSWORD,
  ].some((value) => Boolean(value?.trim()));

  const config: TelegramMemoryConfig = {
    openai: {
      apiKey: env.OPENAI_API_KEY ?? '',
      llmModel: env.OPENAI_MODEL,
      embeddingModel: env.OPENAI_EMBEDDING_MODEL,
      baseURL: env.OPENAI_BASE_URL,
    },
    qdrant: {
      url: env.QDRANT_URL ?? '',
      apiKey: env.QDRANT_API_KEY,
      collectionName: env.QDRANT_COLLECTION_NAME || undefined,
      vectorSize: parseOptionalInteger(env.QDRANT_VECTOR_SIZE),
    },
    sqlite: {
      path: env.TELEGRAM_MEMORY_SQLITE_PATH || undefined,
    },
    autoCleanup: parseOptionalBoolean(env.TELEGRAM_MEMORY_AUTO_CLEANUP),
    cleanupInterval: parseOptionalInteger(env.TELEGRAM_MEMORY_CLEANUP_INTERVAL),
  };

  if (hasNeo4jField) {
    config.neo4j = {
      uri: env.NEO4J_URI ?? '',
      username: env.NEO4J_USERNAME ?? '',
      password: env.NEO4J_PASSWORD ?? '',
      database: env.NEO4J_DATABASE || undefined,
    };
  }

  assertValidTelegramMemoryConfig(config);
  return config;
}

export async function createTelegramMemoryFromEnv(
  options: TelegramMemoryFromEnvOptions = {},
  dependencies: TelegramMemoryDependencies = {}
): Promise<TelegramMemory> {
  return createTelegramMemory(telegramMemoryConfigFromEnv(options), dependencies);
}

function parseOptionalInteger(value?: string): number | undefined {
  if (!value?.trim()) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function parseOptionalBoolean(value?: string): boolean | undefined {
  if (!value?.trim()) {
    return undefined;
  }

  return value === 'true' || value === '1';
}

function formatErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
