# Quick Start

The default setup only needs:

- one supported LLM provider API key
- a local writable directory

## 1. Install

```bash
npm install telegram-agent-memory
```

## 2. Configure Environment Variables

```bash
TELEGRAM_MEMORY_LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
TELEGRAM_MEMORY_DIR=./data/telegram-memory
TELEGRAM_MEMORY_POLICY=Remember user preferences and important status changes. Ignore filler chat.
```

Anthropic example:

```bash
TELEGRAM_MEMORY_LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-3-5-haiku-latest
TELEGRAM_MEMORY_DIR=./data/telegram-memory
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

By default, stable profile memory is shared across groups for the same `userId`. Daily memory stays group-specific.

## 6. Telegram Actor Mapping

- `userId = String(ctx.from.id)`
- `groupId = String(ctx.chat.id)`

Use the same mapping for both writes and recalls.

If you explicitly want old-style group-isolated profiles, set:

```bash
TELEGRAM_MEMORY_SHARE_PROFILE_ACROSS_GROUPS=false
```

For the full product overview, see [README.md](./README.md).
