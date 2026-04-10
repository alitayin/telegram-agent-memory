import OpenAI from 'openai';
import { createTelegramMemoryFromEnv } from '../src';

const OPENAI_CHAT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

type TelegramUpdate = {
  chatId: string;
  userId: string;
  username?: string;
  text: string;
  reply(text: string): Promise<void>;
  messageId?: string | number;
};

function getTelegramActor(update: TelegramUpdate) {
  return {
    userId: update.userId,
    groupId: update.chatId,
    username: update.username,
    metadata: {
      telegramMessageId: update.messageId,
    },
  };
}

export async function buildTelegramMessageHandler() {
  const memory = await createTelegramMemoryFromEnv(
    {},
    {
      logger: console,
    },
  );

  const preflight = await memory.preflight();
  if (!preflight.ok) {
    throw new Error(
      `TelegramMemory preflight failed: ${preflight.checks
        .filter((check) => !check.ok && check.fatal)
        .map((check) => `${check.name}: ${check.message}`)
        .join('; ')}`,
    );
  }

  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  return async function handleTelegramUpdate(update: TelegramUpdate) {
    const messageText = update.text.trim();
    if (!messageText) {
      return;
    }

    const actor = getTelegramActor(update);

    await memory.remember(messageText, actor);

    const { text: memoryContext } = await memory.context(messageText, {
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
            'Use the member memory context when it helps.',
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

    const response = completion.choices[0]?.message?.content || 'I do not have a good reply yet.';
    await update.reply(response);
  };
}

/*
Example adapter sketch:

const handleTelegramUpdate = await buildTelegramMessageHandler();

telegramAdapter.onMessage(async (message) => {
  await handleTelegramUpdate({
    chatId: String(message.chat.id),
    userId: String(message.from.id),
    username: message.from.username,
    text: message.text,
    messageId: message.message_id,
    reply: (text) => telegramAdapter.reply(message, text),
  });
});
*/
