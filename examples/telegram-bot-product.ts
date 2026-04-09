/**
 * Telegram bot example using the product-facing API.
 *
 * Required env:
 * - TELEGRAM_BOT_TOKEN
 * - OPENAI_API_KEY
 * - QDRANT_URL
 *
 * Optional env:
 * - OPENAI_MODEL
 * - OPENAI_EMBEDDING_MODEL
 * - QDRANT_API_KEY
 * - TELEGRAM_MEMORY_SQLITE_PATH
 * - NEO4J_URI / NEO4J_USERNAME / NEO4J_PASSWORD
 */

import { Bot, Context } from 'grammy';
import OpenAI from 'openai';
import { createTelegramMemoryFromEnv } from '../src';

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const OPENAI_CHAT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

if (!TELEGRAM_BOT_TOKEN) {
  throw new Error('TELEGRAM_BOT_TOKEN is required');
}

async function createBotMemory() {
  const memory = await createTelegramMemoryFromEnv(
    {},
    {
      logger: console,
    }
  );

  const preflight = await memory.preflight();
  if (!preflight.ok) {
    throw new Error(
      `TelegramMemory preflight failed: ${preflight.checks
        .filter((check) => !check.ok && check.fatal)
        .map((check) => `${check.name}: ${check.message}`)
        .join('; ')}`
    );
  }

  return memory;
}

function getTelegramActor(ctx: Context) {
  return {
    userId: String(ctx.from?.id ?? 'unknown'),
    groupId: String(ctx.chat?.id ?? 'unknown'),
    username: ctx.from?.username,
    metadata: {
      telegramMessageId: ctx.message?.message_id,
    },
  };
}

async function main() {
  const memory = await createBotMemory();
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const bot = new Bot(TELEGRAM_BOT_TOKEN);

  bot.on('message:text', async (ctx) => {
    const messageText = ctx.message.text.trim();
    if (!messageText) {
      return;
    }

    const actor = getTelegramActor(ctx);

    await memory.rememberTelegramMessage(messageText, actor);

    const { text: memoryContext } = await memory.buildPromptContext(messageText, {
      userId: actor.userId,
      groupId: actor.groupId,
      limit: 5,
    });

    const completion = await openai.chat.completions.create({
      model: OPENAI_CHAT_MODEL,
      temperature: 0.6,
      messages: [
        {
          role: 'system',
          content: [
            'You are a Telegram group assistant.',
            'Use the long-term memory context when it helps.',
            'Do not invent facts that are not in memory or the current message.',
            '',
            memoryContext,
          ].join('\n'),
        },
        {
          role: 'user',
          content: messageText,
        },
      ],
    });

    const response = completion.choices[0]?.message?.content || '我暂时没有合适的回复。';
    await ctx.reply(response);
  });

  bot.command('memory_search', async (ctx) => {
    const query = ctx.match?.trim();
    if (!query) {
      await ctx.reply('用法: /memory_search 关键词');
      return;
    }

    const actor = getTelegramActor(ctx);
    const results = await memory.recall(query, {
      userId: actor.userId,
      groupId: actor.groupId,
      limit: 5,
    });

    await ctx.reply(
      results.length === 0
        ? '没有找到相关长期记忆。'
        : results.map((result, index) => `${index + 1}. ${result.memory.content}`).join('\n')
    );
  });

  bot.command('memory_stats', async (ctx) => {
    const actor = getTelegramActor(ctx);
    const stats = await memory.getUserMemoryStats(actor.userId);
    await ctx.reply(JSON.stringify(stats, null, 2));
  });

  process.once('SIGINT', () => memory.rawManager.destroy());
  process.once('SIGTERM', () => memory.rawManager.destroy());

  await bot.start();
}

main().catch((error) => {
  console.error('telegram-bot-product example failed:', error);
  process.exit(1);
});
