import {
  assertValidTelegramMemoryConfig,
  createTelegramMemory,
  createTelegramMemoryFromEnv,
  TelegramMemory,
  TelegramMemoryConfigError,
  telegramMemoryConfigFromEnv,
  validateTelegramMemoryConfig,
} from '../../src/telegram/TelegramMemory';
import { IntelligentMemoryManager } from '../../src/intelligence/IntelligentMemoryManager';
import { createIntelligentMemoryTestDeps } from '../helpers/intelligent-memory-test-utils';
import type { LLMProvider } from '../../src/intelligence/types';

describe('TelegramMemory', () => {
  it('should map Telegram actor fields to IntelligentMemoryManager.add', async () => {
    const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    const manager = new IntelligentMemoryManager({
      llm,
      vectorEngine,
      metadataStore,
      vectorStore,
    });
    const telegramMemory = new TelegramMemory(manager);

    const result = await telegramMemory.rememberTelegramMessage(
      '我喜欢喝咖啡',
      {
        userId: 'tg_user_1',
        groupId: 'tg_group_1',
        username: 'alice',
      }
    );

    expect(result.summary.added).toBeGreaterThan(0);

    const recalled = await telegramMemory.recall('咖啡', {
      userId: 'tg_user_1',
      groupId: 'tg_group_1',
    });

    expect(recalled.length).toBeGreaterThan(0);
    expect(recalled.every((item) => item.memory.metadata.userId === 'tg_user_1')).toBe(true);
  });

  it('should build Telegram prompt context', async () => {
    const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    const manager = new IntelligentMemoryManager({
      llm,
      vectorEngine,
      metadataStore,
      vectorStore,
    });
    const telegramMemory = new TelegramMemory(manager);

    await telegramMemory.rememberTelegramMessage('我在北京工作', {
      userId: 'tg_user_2',
      groupId: 'tg_group_2',
    });

    const context = await telegramMemory.buildPromptContext('用户在哪里工作？', {
      userId: 'tg_user_2',
      groupId: 'tg_group_2',
    });

    expect(context.text).toContain('Relevant long-term memory');
    expect(context.memories.length).toBeGreaterThan(0);
  });

  it('should allow dependency injection through createTelegramMemory', async () => {
    const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    const manager = new IntelligentMemoryManager({
      llm,
      vectorEngine,
      metadataStore,
      vectorStore,
    });

    const telegramMemory = await createTelegramMemory(
      {
        openai: { apiKey: 'test-key' },
        qdrant: { url: 'http://localhost:6333' },
      },
      { manager }
    );

    await telegramMemory.rememberTelegramMessage('我喜欢披萨', {
      userId: 'tg_user_3',
      groupId: 'tg_group_3',
    });

    const results = await telegramMemory.recall('披萨', {
      userId: 'tg_user_3',
      groupId: 'tg_group_3',
    });

    expect(results.some((result) => result.memory.content.includes('披萨'))).toBe(true);
  });

  it('should validate missing required config fields', () => {
    const issues = validateTelegramMemoryConfig({
      openai: { apiKey: '' },
      qdrant: { url: '' },
    });

    expect(issues.some((issue) => issue.field === 'openai.apiKey')).toBe(true);
    expect(issues.some((issue) => issue.field === 'qdrant.url')).toBe(true);
  });

  it('should throw a user-facing config error for invalid config', () => {
    expect(() => assertValidTelegramMemoryConfig({
      openai: { apiKey: '' },
      qdrant: { url: '' },
    })).toThrow(TelegramMemoryConfigError);
  });

  it('should build config from environment variables', () => {
    const config = telegramMemoryConfigFromEnv({
      env: {
        OPENAI_API_KEY: 'sk-test',
        QDRANT_URL: 'http://localhost:6333',
        TELEGRAM_MEMORY_SQLITE_PATH: './tmp/memory.db',
      },
    });

    expect(config.openai.apiKey).toBe('sk-test');
    expect(config.qdrant.url).toBe('http://localhost:6333');
    expect(config.sqlite?.path).toBe('./tmp/memory.db');
  });

  it('should create TelegramMemory from environment variables', async () => {
    const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    const telegramMemory = await createTelegramMemoryFromEnv(
      {
        env: {
          OPENAI_API_KEY: 'sk-test',
          QDRANT_URL: 'http://localhost:6333',
        },
      },
      {
        llm,
        vectorEngine,
        metadataStore,
        vectorStore,
      }
    );

    await telegramMemory.rememberTelegramMessage('我喜欢寿司', {
      userId: 'tg_user_4',
      groupId: 'tg_group_4',
    });

    const results = await telegramMemory.recall('寿司', {
      userId: 'tg_user_4',
      groupId: 'tg_group_4',
    });

    expect(results.some((result) => result.memory.content.includes('寿司'))).toBe(true);
  });

  it('should support startup logger hooks', async () => {
    const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    const logger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };

    await createTelegramMemory(
      {
        openai: { apiKey: 'sk-test' },
        qdrant: { url: 'http://localhost:6333' },
      },
      {
        llm,
        vectorEngine,
        metadataStore,
        vectorStore,
        logger,
      }
    );

    expect(logger.debug).toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('should return health status for injected stores', async () => {
    const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    const telegramMemory = await createTelegramMemory(
      {
        openai: { apiKey: 'sk-test' },
        qdrant: { url: 'http://localhost:6333' },
      },
      {
        llm,
        vectorEngine,
        metadataStore,
        vectorStore,
      }
    );

    const health = await telegramMemory.checkHealth();
    expect(health.ok).toBe(true);
  });

  it('should return a product-facing preflight report', async () => {
    const { llm, vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    const logger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const telegramMemory = await createTelegramMemory(
      {
        openai: { apiKey: 'sk-test' },
        qdrant: { url: 'http://localhost:6333' },
      },
      {
        llm,
        vectorEngine,
        metadataStore,
        vectorStore,
        logger,
      }
    );

    const report = await telegramMemory.preflight();

    expect(report.ok).toBe(true);
    expect(report.checks.some((check) => check.name === 'config' && check.ok)).toBe(true);
    expect(report.checks.some((check) => check.name === 'metadata' && check.ok)).toBe(true);
    expect(report.checks.some((check) => check.name === 'qdrant' && check.ok)).toBe(true);
    expect(logger.info).toHaveBeenCalledWith(
      'TelegramMemory preflight completed.',
      expect.objectContaining({ ok: true })
    );
  });

  it('should log advanced extraction failures through injected logger', async () => {
    const { vectorEngine, metadataStore, vectorStore } = createIntelligentMemoryTestDeps();
    const logger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const failingLLM: LLMProvider = {
      async generate() {
        throw new Error('llm exploded');
      },
    };

    const manager = new IntelligentMemoryManager({
      llm: failingLLM,
      vectorEngine,
      metadataStore,
      vectorStore,
      logger,
    });

    const result = await manager.add('我喜欢喝咖啡', {
      userId: 'tg_user_5',
      sessionId: 'tg_group_5',
    });

    expect(result.summary.skipped).toBe(1);
    expect(logger.error).toHaveBeenCalledWith(
      'LLM extraction failed.',
      expect.objectContaining({ error: 'llm exploded' })
    );
  });

  it('should keep the root package export product-focused', async () => {
    const pkg = await import('../../src');

    expect(pkg.createTelegramMemory).toBeDefined();
    expect(pkg.TelegramMemory).toBeDefined();
    expect('IntelligentMemoryManager' in pkg).toBe(false);
    expect('OpenAIProvider' in pkg).toBe(false);
    expect('QdrantStore' in pkg).toBe(false);
  });
});
