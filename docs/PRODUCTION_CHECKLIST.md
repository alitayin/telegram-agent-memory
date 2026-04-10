# Production Checklist

## 1. Environment Variables

Minimum required:

```bash
TELEGRAM_MEMORY_LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...
```

Common optional variables:

```bash
OPENAI_MODEL=gpt-4o-mini
OPENAI_BASE_URL=
OPENAI_EMBEDDING_MODEL=
OPENAI_HEADERS_JSON=
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-3-5-haiku-latest
ANTHROPIC_BASE_URL=
ANTHROPIC_HEADERS_JSON=
TELEGRAM_MEMORY_DIR=./data/telegram-memory
TELEGRAM_MEMORY_POLICY=Remember user preferences and important status changes. Ignore filler chat.
TELEGRAM_MEMORY_RECENT_DAYS=3
TELEGRAM_MEMORY_MAX_PROFILE_FACTS=40
TELEGRAM_MEMORY_MAX_FACTS_PER_MESSAGE=8
```

## 2. Keep Actor Mapping Stable

- `userId = String(ctx.from.id)`
- `groupId = String(ctx.chat.id)`

Do not mix usernames, nicknames, and database auto-increment IDs.

Your host Telegram bot still needs its own `TELEGRAM_BOT_TOKEN`, but that is a bot application requirement, not a library requirement.

## 3. Pass a Logger During Initialization

```ts
const memory = await createTelegramMemoryFromEnv(
  {},
  {
    logger: console,
  },
);
```

## 4. Use `context()` Before Replying

```ts
const context = await memory.context(messageText, {
  userId,
  groupId,
  limit: 5,
});
```

`context()` already includes stable profile memory and automatically adds relevant recent memory. The host bot does not need separate profile-vs-daily logic.

## 5. Back Up the Persistence Directory

Back up:

- `TELEGRAM_MEMORY_DIR`

That is where the actual long-term memory lives.

## 6. Monitor These Signals

- LLM provider call failures
- memory directory write failures
- `preflight()` failures
- abnormal per-user memory growth
