import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  assertValidTelegramMemoryConfig,
  createTelegramMemory,
  createTelegramMemoryFromEnv,
  TelegramMemory,
  TelegramMemoryConfigError,
  telegramMemoryConfigFromEnv,
  validateTelegramMemoryConfig,
} from '../../src/telegram/TelegramMemory';
import {
  MockLLMProvider,
  MockTelegramEmbeddingProvider,
} from '../helpers/intelligent-memory-test-utils';
import { TelegramEmbeddingProvider } from '../../src/telegram/local-index';

async function makeTempDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'telegram-memory-'));
}

function makeDeps() {
  return {
    llm: new MockLLMProvider(),
    embedder: new MockTelegramEmbeddingProvider(),
  };
}

class ScenarioLLMProvider extends MockLLMProvider {
  async generate(prompt: string): Promise<string> {
    const message = prompt.match(/message:\s*"([\s\S]*?)"/)?.[1]?.trim() ?? '';
    const lower = message.toLowerCase();

    if (lower.includes('concise')) {
      return JSON.stringify({
        should_store: true,
        profile_facts: [{
          kind: 'profile',
          summary: 'Prefers concise answers',
          content: 'The member prefers concise answers.',
          category: 'personal',
          tags: ['style', 'concise'],
          importance: 0.9,
          confidence: 0.95,
        }],
        daily_facts: [],
      });
    }

    if (lower.includes('today') || lower.includes('tomorrow') || lower.includes('webhook')) {
      return JSON.stringify({
        should_store: true,
        profile_facts: [],
        daily_facts: [{
          kind: 'daily',
          summary: 'Debugging the payment webhook',
          content: 'Today the member is debugging the payment webhook.',
          category: 'work',
          tags: ['payment', 'webhook', 'debugging'],
          importance: 0.82,
          confidence: 0.93,
        }],
      });
    }

    return JSON.stringify({
      should_store: false,
      profile_facts: [],
      daily_facts: [],
    });
  }
}

class FailingEmbeddingProvider implements TelegramEmbeddingProvider {
  readonly model = 'failing-embedding';

  async embed(): Promise<number[][]> {
    throw new Error('embedding unavailable');
  }
}

class InvalidJsonLLMProvider extends MockLLMProvider {
  async generate(): Promise<string> {
    return 'not valid json';
  }
}

describe('TelegramMemory', () => {
  it('should write profile and daily memory files from extracted facts', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      makeDeps(),
    );

    const result = await telegramMemory.remember(
      'I like coffee and now work in Beijing.',
      {
        userId: 'tg_user_1',
        groupId: 'tg_group_1',
        username: 'alice',
      },
    );

    expect(result.skipped).toBe(false);
    expect(result.summary.added).toBeGreaterThan(0);

    const profilePath = path.join(
      rootDir,
      'groups',
      'tg_group_1',
      'members',
      'tg_user_1',
      'PROFILE.md',
    );
    const profileContent = await fs.readFile(profilePath, 'utf8');

    expect(profileContent).toContain('Member Profile');
    expect(profileContent).toContain('I like coffee');

    const indexPath = path.join(
      rootDir,
      'groups',
      'tg_group_1',
      'members',
      'tg_user_1',
      'INDEX.json',
    );
    const indexContent = await fs.readFile(indexPath, 'utf8');
    expect(indexContent).toContain('"entries"');
  });

  it('should return only newly added profile facts for the current message', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      makeDeps(),
    );

    await telegramMemory.remember('I like coffee', {
      userId: 'tg_user_added',
      groupId: 'tg_group_added',
    });

    const second = await telegramMemory.remember('I work in Beijing', {
      userId: 'tg_user_added',
      groupId: 'tg_group_added',
    });

    expect(second.profileFacts).toHaveLength(1);
    expect(second.profileFacts[0]?.content).toContain('I work in Beijing');
    expect(second.summary.profile).toBe(1);
  });

  it('should merge repeated profile facts instead of duplicating them', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new ScenarioLLMProvider(),
        embedder: new MockTelegramEmbeddingProvider(),
      },
    );

    await telegramMemory.remember('I prefer concise answers.', {
      userId: 'tg_user_merge',
      groupId: 'tg_group_merge',
    });
    await telegramMemory.remember('I still prefer concise answers.', {
      userId: 'tg_user_merge',
      groupId: 'tg_group_merge',
    });

    const profilePath = path.join(
      rootDir,
      'groups',
      'tg_group_merge',
      'members',
      'tg_user_merge',
      'PROFILE.json',
    );
    const profile = JSON.parse(await fs.readFile(profilePath, 'utf8')) as { facts: Array<{ summary: string }> };
    expect(profile.facts).toHaveLength(1);
    expect(profile.facts[0]?.summary).toContain('Prefers concise answers');
  });

  it('should build prompt context from file-first memory', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      makeDeps(),
    );

    await telegramMemory.remember('I work in Beijing', {
      userId: 'tg_user_2',
      groupId: 'tg_group_2',
    });

    const context = await telegramMemory.context('Where does this user work?', {
      userId: 'tg_user_2',
      groupId: 'tg_group_2',
    });

    expect(context.text).toContain('Member profile:');
    expect(context.memories.length).toBeGreaterThan(0);
  });

  it('should allow dependency injection through createTelegramMemory', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      makeDeps(),
    );

    const results = await telegramMemory.remember('I like pizza', {
      userId: 'tg_user_3',
      groupId: 'tg_group_3',
    });

    expect(results.summary.added).toBeGreaterThan(0);
  });

  it('should always include profile memory and automatically add only relevant daily memory', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new ScenarioLLMProvider(),
        embedder: new MockTelegramEmbeddingProvider(),
      },
    );

    await telegramMemory.remember('I prefer concise answers.', {
      userId: 'tg_user_context',
      groupId: 'tg_group_context',
    });
    await telegramMemory.remember('Today I am debugging the payment webhook.', {
      userId: 'tg_user_context',
      groupId: 'tg_group_context',
    });

    const workContext = await telegramMemory.context('Can you help with the webhook issue?', {
      userId: 'tg_user_context',
      groupId: 'tg_group_context',
    });
    expect(workContext.text).toContain('Member profile:');
    expect(workContext.text).toContain('Prefers concise answers');
    expect(workContext.text).toContain('Relevant recent memory:');
    expect(workContext.text).toContain('payment webhook');

    const styleContext = await telegramMemory.context('What reply style should I use?', {
      userId: 'tg_user_context',
      groupId: 'tg_group_context',
    });
    expect(styleContext.text).toContain('Prefers concise answers');
    expect(styleContext.text).not.toContain('payment webhook');
  });

  it('should refresh the local index after memory deletion', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new ScenarioLLMProvider(),
        embedder: new MockTelegramEmbeddingProvider(),
      },
    );

    const rememberResult = await telegramMemory.remember('Today I am debugging the payment webhook.', {
      userId: 'tg_user_delete',
      groupId: 'tg_group_delete',
    });
    const dailyId = rememberResult.dailyFacts[0]?.id;
    expect(dailyId).toBeTruthy();

    const beforeDelete = await telegramMemory.recall('webhook', {
      userId: 'tg_user_delete',
      groupId: 'tg_group_delete',
    });
    expect(beforeDelete.some((result) => result.content.includes('payment webhook'))).toBe(true);

    await telegramMemory.deleteMemory(dailyId!);

    const afterDelete = await telegramMemory.recall('webhook', {
      userId: 'tg_user_delete',
      groupId: 'tg_group_delete',
    });
    expect(afterDelete.some((result) => result.content.includes('payment webhook'))).toBe(false);
  });

  it('should fall back gracefully when the embedding layer is unavailable', async () => {
    const rootDir = await makeTempDir();
    const logger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new ScenarioLLMProvider(),
        embedder: new FailingEmbeddingProvider(),
        logger,
      },
    );

    await telegramMemory.remember('I prefer concise answers.', {
      userId: 'tg_user_fallback',
      groupId: 'tg_group_fallback',
    });

    const context = await telegramMemory.context('How should I reply?', {
      userId: 'tg_user_fallback',
      groupId: 'tg_group_fallback',
    });

    expect(context.text).toContain('Member profile:');
    expect(context.text).toContain('Prefers concise answers');
    expect(logger.warn).toHaveBeenCalled();
  });

  it('should refresh the local index after memory updates', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new ScenarioLLMProvider(),
        embedder: new MockTelegramEmbeddingProvider(),
      },
    );

    const rememberResult = await telegramMemory.remember('Today I am debugging the payment webhook.', {
      userId: 'tg_user_update',
      groupId: 'tg_group_update',
    });
    const dailyId = rememberResult.dailyFacts[0]?.id;
    expect(dailyId).toBeTruthy();

    await telegramMemory.updateMemory(dailyId!, {
      content: 'Today the member is debugging the billing webhook.',
      summary: 'Debugging the billing webhook',
    });

    const results = await telegramMemory.recall('billing webhook', {
      userId: 'tg_user_update',
      groupId: 'tg_group_update',
    });
    expect(results.some((result) => result.content.includes('billing webhook'))).toBe(true);
  });

  it('should skip writes safely when extraction returns invalid JSON', async () => {
    const rootDir = await makeTempDir();
    const logger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new InvalidJsonLLMProvider(),
        embedder: new MockTelegramEmbeddingProvider(),
        logger,
      },
    );

    const result = await telegramMemory.remember('This should not be stored.', {
      userId: 'tg_user_invalid',
      groupId: 'tg_group_invalid',
    });

    expect(result.skipped).toBe(true);
    expect(logger.warn).toHaveBeenCalled();

    const context = await telegramMemory.context('anything', {
      userId: 'tg_user_invalid',
      groupId: 'tg_group_invalid',
    });
    expect(context.text).toContain('No saved profile yet.');
  });

  it('should validate missing required config fields', () => {
    const issues = validateTelegramMemoryConfig({
      apiKey: '',
    });

    expect(issues.some((issue) => issue.field === 'apiKey')).toBe(true);
  });

  it('should throw a user-facing config error for invalid config', () => {
    expect(() =>
      assertValidTelegramMemoryConfig({
        apiKey: '',
      }),
    ).toThrow(TelegramMemoryConfigError);
  });

  it('should build config from environment variables', () => {
    const config = telegramMemoryConfigFromEnv({
      env: {
        OPENAI_API_KEY: 'sk-test',
        TELEGRAM_MEMORY_DIR: './tmp/memory',
        TELEGRAM_MEMORY_RECENT_DAYS: '5',
      },
    });

    expect(config.apiKey).toBe('sk-test');
    expect(config.dir).toBe('./tmp/memory');
    expect(config.behavior?.recentDays).toBe(5);
  });

  it('should create TelegramMemory from environment variables', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemoryFromEnv(
      {
        env: {
          OPENAI_API_KEY: 'sk-test',
          TELEGRAM_MEMORY_DIR: rootDir,
        },
      },
      makeDeps(),
    );

    await telegramMemory.remember('I like sushi', {
      userId: 'tg_user_4',
      groupId: 'tg_group_4',
    });

    const results = await telegramMemory.recall('sushi', {
      userId: 'tg_user_4',
      groupId: 'tg_group_4',
    });

    expect(results.some((result) => result.content.toLowerCase().includes('sushi'))).toBe(true);
  });

  it('should support startup logger hooks', async () => {
    const rootDir = await makeTempDir();
    const logger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };

    await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        ...makeDeps(),
        logger,
      },
    );

    expect(logger.info).toHaveBeenCalledWith(
      'TelegramMemory preflight completed.',
      expect.objectContaining({ ok: true }),
    );
  });

  it('should fail fast when createTelegramMemory preflight fails', async () => {
    const rootDir = await makeTempDir();
    await fs.chmod(rootDir, 0o400);

    await expect(
      createTelegramMemory(
        {
          apiKey: 'sk-test',
          dir: rootDir,
        },
        makeDeps(),
      ),
    ).rejects.toThrow('TelegramMemory preflight failed');

    await fs.chmod(rootDir, 0o700);
  });

  it('should return health status for file storage', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      makeDeps(),
    );

    const health = await telegramMemory.checkHealth();
    expect(health.ok).toBe(true);
    expect(health.checks.some((check) => check.name === 'storage' && check.ok)).toBe(true);
  });

  it('should return a product-facing preflight report', async () => {
    const rootDir = await makeTempDir();
    const logger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        ...makeDeps(),
        logger,
      },
    );

    const report = await telegramMemory.preflight();

    expect(report.ok).toBe(true);
    expect(report.checks.some((check) => check.name === 'config' && check.ok)).toBe(true);
    expect(report.checks.some((check) => check.name === 'storage' && check.ok)).toBe(true);
    expect(report.checks.some((check) => check.name === 'openai' && check.ok)).toBe(true);
  });

  it('should keep the root package export product-focused', async () => {
    const pkg = await import('../../src');

    expect(pkg.createTelegramMemory).toBeDefined();
    expect(pkg.TelegramMemory).toBeDefined();
    expect('IntelligentMemoryManager' in pkg).toBe(false);
    expect('OpenAIProvider' in pkg).toBe(false);
    expect('QdrantStore' in pkg).toBe(false);
  });

  it('should allow constructing TelegramMemory directly', async () => {
    const rootDir = await makeTempDir();
    const telegramMemory = new TelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      makeDeps(),
    );

    const result = await telegramMemory.remember('I like coffee', {
      userId: 'tg_user_5',
      groupId: 'tg_group_5',
    });

    expect(result.summary.added).toBeGreaterThan(0);
  });
});
