import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createTelegramMemory } from '../../src/telegram/TelegramMemory';
import type { LLMProvider } from '../../src/intelligence/types';
import type { TelegramEmbeddingProvider } from '../../src/telegram/local-index';
import { MockTelegramEmbeddingProvider } from '../helpers/telegram-memory-test-utils';

type EvaluationCase = {
  name: string;
  message: string;
  expected: {
    skipped: boolean;
    profile: number;
    daily: number;
  };
  payload: {
    should_store: boolean;
    profile_facts: Array<Record<string, unknown>>;
    daily_facts: Array<Record<string, unknown>>;
  };
};

class FixtureLLMProvider implements LLMProvider {
  constructor(private readonly cases: Map<string, EvaluationCase>) {}

  async generate(prompt: string): Promise<string> {
    const message = prompt.match(/message:\s*"([\s\S]*?)"/)?.[1]?.trim() ?? '';
    const fixture = this.cases.get(message);
    if (!fixture) {
      return JSON.stringify({
        should_store: false,
        profile_facts: [],
        daily_facts: [],
      });
    }
    return JSON.stringify(fixture.payload);
  }
}

class LexicalEmbeddingProvider implements TelegramEmbeddingProvider {
  readonly model = 'lexical-fixture-embedding';

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => {
      const lower = text.toLowerCase();
      return [
        lower.includes('coffee') || text.includes('咖啡') ? 1 : 0,
        lower.includes('payment') ||
        lower.includes('webhook') ||
        text.includes('支付') ||
        text.includes('回调')
          ? 1
          : 0,
        lower.includes('shanghai') || text.includes('上海') ? 1 : 0,
        lower.includes('concise') || text.includes('简洁') || lower.includes('short') ? 1 : 0,
        lower.includes('client') || text.includes('客户') ? 1 : 0,
        lower.includes('official') || lower.includes('formal') || text.includes('正式') ? 1 : 0,
      ];
    });
  }
}

async function makeTempDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'telegram-memory-eval-'));
}

async function loadFixtures(): Promise<EvaluationCase[]> {
  const filePath = path.join(__dirname, '../../test-data/telegram-memory/evaluation-cases.json');
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(raw) as EvaluationCase[];
}

describe('TelegramMemory evaluation fixtures', () => {
  it('should match the fixture expectations for profile, daily, and skip decisions', async () => {
    const fixtures = await loadFixtures();
    const fixtureMap = new Map(fixtures.map((fixture) => [fixture.message, fixture]));
    const rootDir = await makeTempDir();
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new FixtureLLMProvider(fixtureMap),
        embedder: new MockTelegramEmbeddingProvider(),
      },
    );

    for (const fixture of fixtures) {
      const result = await telegramMemory.remember(fixture.message, {
        userId: `user_${fixture.name}`,
        groupId: 'group_eval',
      });

      expect(result.skipped).toBe(fixture.expected.skipped);
      expect(result.summary.profile).toBe(fixture.expected.profile);
      expect(result.summary.daily).toBe(fixture.expected.daily);
    }
  });

  it('should keep profile memory always on and only recall relevant daily memory for the current message', async () => {
    const rootDir = await makeTempDir();
    const fixtures = await loadFixtures();
    const fixtureMap = new Map(fixtures.map((fixture) => [fixture.message, fixture]));
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new FixtureLLMProvider(fixtureMap),
        embedder: new LexicalEmbeddingProvider(),
      },
    );

    await telegramMemory.remember('I prefer concise answers.', {
      userId: 'user_context_eval',
      groupId: 'group_context_eval',
    });
    await telegramMemory.remember(
      'I love hand-brew coffee, and today I am debugging the payment webhook.',
      {
        userId: 'user_context_eval',
        groupId: 'group_context_eval',
      },
    );
    await telegramMemory.remember(
      'Tomorrow morning I will fly to Shanghai for a customer meeting.',
      {
        userId: 'user_context_eval',
        groupId: 'group_context_eval',
      },
    );

    const webhookContext = await telegramMemory.context('Can you help with the webhook issue?', {
      userId: 'user_context_eval',
      groupId: 'group_context_eval',
    });
    expect(webhookContext.text).toContain('Prefers concise answers');
    expect(webhookContext.text).toContain('Debugging the payment webhook');
    expect(webhookContext.text).not.toContain('Flying to Shanghai for a customer meeting');

    const travelContext = await telegramMemory.context('What is happening in Shanghai?', {
      userId: 'user_context_eval',
      groupId: 'group_context_eval',
    });
    expect(travelContext.text).toContain('Prefers concise answers');
    expect(travelContext.text).toContain('Flying to Shanghai for a customer meeting');
    expect(travelContext.text).not.toContain('Debugging the payment webhook');
  });

  it('should share stable profile memory across groups while keeping daily memory group-specific', async () => {
    const rootDir = await makeTempDir();
    const fixtures = await loadFixtures();
    const fixtureMap = new Map(fixtures.map((fixture) => [fixture.message, fixture]));
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new FixtureLLMProvider(fixtureMap),
        embedder: new LexicalEmbeddingProvider(),
      },
    );

    await telegramMemory.remember('I prefer concise answers.', {
      userId: 'shared_user',
      groupId: 'group_alpha',
    });
    await telegramMemory.remember(
      'Tomorrow morning I will fly to Shanghai for a customer meeting.',
      {
        userId: 'shared_user',
        groupId: 'group_beta',
      },
    );

    const alphaContext = await telegramMemory.context('How should I respond?', {
      userId: 'shared_user',
      groupId: 'group_alpha',
    });
    expect(alphaContext.text).toContain('Prefers concise answers');
    expect(alphaContext.text).not.toContain('Flying to Shanghai');

    const betaContext = await telegramMemory.context('What is happening in Shanghai?', {
      userId: 'shared_user',
      groupId: 'group_beta',
    });
    expect(betaContext.text).toContain('Prefers concise answers');
    expect(betaContext.text).toContain('Flying to Shanghai');
  });

  it('should support Chinese recall and keep unrelated daily memory out of context', async () => {
    const rootDir = await makeTempDir();
    const fixtures = await loadFixtures();
    const fixtureMap = new Map(fixtures.map((fixture) => [fixture.message, fixture]));
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new FixtureLLMProvider(fixtureMap),
        embedder: new LexicalEmbeddingProvider(),
      },
    );

    await telegramMemory.remember('我更喜欢简洁一点的回复。', {
      userId: 'user_zh_eval',
      groupId: 'group_zh_eval',
    });
    await telegramMemory.remember('我今天在排查支付回调问题。', {
      userId: 'user_zh_eval',
      groupId: 'group_zh_eval',
    });
    await telegramMemory.remember('我明天要去 Shanghai 跟 client 开会。', {
      userId: 'user_zh_eval',
      groupId: 'group_zh_eval',
    });

    const context = await telegramMemory.context('他今天在排查什么支付回调问题？', {
      userId: 'user_zh_eval',
      groupId: 'group_zh_eval',
    });

    expect(context.text).toContain('偏好简洁回复');
    expect(context.text).toContain('支付回调问题');
    expect(context.text).not.toContain('Shanghai for a client meeting');
  });

  it('should support mixed-language style and travel queries', async () => {
    const rootDir = await makeTempDir();
    const fixtures = await loadFixtures();
    const fixtureMap = new Map(fixtures.map((fixture) => [fixture.message, fixture]));
    const telegramMemory = await createTelegramMemory(
      {
        apiKey: 'sk-test',
        dir: rootDir,
      },
      {
        llm: new FixtureLLMProvider(fixtureMap),
        embedder: new LexicalEmbeddingProvider(),
      },
    );

    await telegramMemory.remember('Reply 可以简短一点，不要太 official。', {
      userId: 'user_mixed_eval',
      groupId: 'group_mixed_eval',
    });
    await telegramMemory.remember('我明天要去 Shanghai 跟 client 开会。', {
      userId: 'user_mixed_eval',
      groupId: 'group_mixed_eval',
    });

    const styleContext = await telegramMemory.context('How should I reply to this user?', {
      userId: 'user_mixed_eval',
      groupId: 'group_mixed_eval',
    });
    expect(styleContext.text).toContain('Prefers short and less formal replies');
    expect(styleContext.text).not.toContain('client meeting');

    const travelContext = await telegramMemory.context('这个用户明天在 Shanghai 做什么？', {
      userId: 'user_mixed_eval',
      groupId: 'group_mixed_eval',
    });
    expect(travelContext.text).toContain('Prefers short and less formal replies');
    expect(travelContext.text).toContain('Shanghai for a client meeting');
  });
});
