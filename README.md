# Telegram Agent Memory

A file-first long-term memory library for Telegram bots.

You only need an OpenAI API key. No external database is required.
This package is intentionally scoped to Telegram memory. External vector databases, graph databases, and generic memory-platform APIs are not part of the public product contract.

The default product flow is simple:

- When a member sends a message, the LLM extracts what is worth remembering
- Long-term member state is written to `PROFILE.md`
- Recent events are written to `memory/YYYY-MM-DD.md`
- Before replying, `context()` always includes stable profile memory and automatically adds relevant recent memory

## Install

```bash
npm install telegram-agent-memory openai
```

## Minimal Setup

```ts
import { createTelegramMemory } from 'telegram-agent-memory';

const memory = await createTelegramMemory({
  apiKey: process.env.OPENAI_API_KEY!,
  whatToRemember: `
  Remember:
  - user preferences
  - ongoing plans
  - important status changes

  Ignore:
  - greetings
  - filler chat
  - one-off small talk
  `,
});
```

## Store Memory

```ts
await memory.remember('I like coffee and usually work in Beijing.', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
  username: 'alice',
});
```

By default, this creates files like:

```text
.telegram-agent-memory/
  groups/
    tg_group_456/
      members/
        tg_user_123/
          PROFILE.md
          PROFILE.json
          INDEX.json
          memory/
            2026-04-10.md
            2026-04-10.json
```

`INDEX.json` is an internal local embedding index used for automatic recall. It is managed by the library and does not require any external database.

## Build Prompt Context

This is the main read path.

`context()` automatically:

- includes stable member profile facts
- searches recent daily memory with the current message
- adds only relevant recent memory when it helps

```ts
const context = await memory.context('What should I know before replying?', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
});

console.log(context.text);
```

The host bot does not need to decide when to use profile memory vs recent memory. The library decides that inside `context()`.

## Optional Recall

`recall()` still exists as a lower-level compatibility API if you want the ranked memory items directly.

## Initialize From Environment

```ts
import { createTelegramMemoryFromEnv } from 'telegram-agent-memory';

const memory = await createTelegramMemoryFromEnv();
```

Common environment variables:

```bash
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
OPENAI_BASE_URL=
TELEGRAM_MEMORY_DIR=./data/telegram-memory
TELEGRAM_MEMORY_POLICY=Remember user preferences and important status changes. Ignore filler chat.
TELEGRAM_MEMORY_RECENT_DAYS=3
TELEGRAM_MEMORY_MAX_PROFILE_FACTS=40
TELEGRAM_MEMORY_MAX_FACTS_PER_MESSAGE=8
```

If `TELEGRAM_MEMORY_DIR` is not set, the default path is `.telegram-agent-memory/` under the current working directory.

## Public API

- `createTelegramMemory(...)`
- `createTelegramMemoryFromEnv(...)`
- `TelegramMemory`
- `remember(...)`
- `context(...)`
- `recall(...)` for lower-level access

## Evaluation

The repo includes fixture-based product tests for Telegram memory behavior:

- extraction into `profile` vs `daily`
- skip behavior for low-value messages
- automatic recent-memory recall inside `context()`
- user/group isolation
- English, Chinese, and mixed-language message coverage

Run them with:

```bash
npm run test:telegram-memory
npm run lint
```

## Design Boundaries

- The library is file-first and does not use Qdrant, Neo4j, or another external vector database as part of the product path
- `INDEX.json` is an internal local semantic index, not a public storage abstraction
- The only supported public entrypoint is the Telegram-focused package root
- Historical generic-memory modules now live under `legacy/` and are not part of the npm surface, the default tests, or the supported architecture

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the explicit product boundary.

## License

MIT
