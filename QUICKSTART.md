# Quick Start

The default setup only needs:

- `OPENAI_API_KEY`
- a local writable directory

## 1. Install

```bash
npm install telegram-agent-memory openai
```

## 2. Configure Environment Variables

```bash
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
TELEGRAM_MEMORY_DIR=./data/telegram-memory
TELEGRAM_MEMORY_POLICY=Remember user preferences and important status changes. Ignore filler chat.
```

If `TELEGRAM_MEMORY_DIR` is not set, files are written to `.telegram-agent-memory/` in the current working directory.

## 3. Initialize

```ts
import { createTelegramMemoryFromEnv } from 'telegram-agent-memory';

const memory = await createTelegramMemoryFromEnv(
  {},
  {
    logger: console,
  },
);
```

## 4. Store Memory When a Message Arrives

```ts
await memory.remember('I like coffee.', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
  username: 'alice',
});
```

## 5. Build Context Before Replying

```ts
const context = await memory.context('What drinks does this user like?', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
  limit: 5,
});

console.log(context.text);
```

`context()` is the main read API. It always includes stable profile memory and automatically adds relevant recent memory when needed.

## 6. Telegram Actor Mapping

- `userId = String(ctx.from.id)`
- `groupId = String(ctx.chat.id)`

Use the same mapping for both writes and recalls.

For the full product overview, see [README.md](./README.md).
