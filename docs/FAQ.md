# FAQ

## What Is This Package?

It is a file-first long-term memory library for Telegram bots.

Default behavior:

- Use an LLM to extract worth-remembering information from incoming messages
- Write long-term member state into `PROFILE.md`
- Write recent events into `memory/YYYY-MM-DD.md`
- Build reply context from stable profile memory plus automatically recalled recent memory

## Do I Need an External Database?

No.

The default product path does not depend on any external database.

You only need:

- `OPENAI_API_KEY`
- a local writable directory
- optional `whatToRemember`

## Where Are Memory Files Stored?

By default:

```text
.telegram-agent-memory/
```

You can also set it with `dir` or the `TELEGRAM_MEMORY_DIR` environment variable.

## What Does the Directory Structure Look Like?

```text
groups/<groupId>/members/<userId>/
  PROFILE.md
  PROFILE.json
  INDEX.json
  memory/
    YYYY-MM-DD.md
    YYYY-MM-DD.json
```

## Why Do Both `.md` and `.json` Exist?

- `.md` is for humans
- `.json` is for stable programmatic reads and writes

The product is still file-first because these files are the real persistence boundary.

`INDEX.json` is an internal local embedding index used for automatic recent-memory recall.

## What Should I Pass as `userId` and `groupId`?

Recommended mapping:

- `userId = String(ctx.from.id)`
- `groupId = String(ctx.chat.id)`

Use the same mapping for both writes and recalls.

## What Is the Difference Between `preflight()` and `checkHealth()`?

- `createTelegramMemory(...)` and `createTelegramMemoryFromEnv(...)` already run `preflight()` internally
- `preflight()` is useful when you want a detailed startup diagnostic report
- `checkHealth()` is better for lightweight runtime checks

They currently check:

- whether the config is complete
- whether the storage directory is writable
- whether the OpenAI key exists

## What If Memory Was Written but Not Recalled?

Check these first:

- whether `userId` is consistent
- whether `groupId` is consistent
- whether the query is actually related to the saved content
- whether the message was judged by the LLM as not worth remembering

## Which Read API Should I Use?

- Use `context()` by default
- Use `recall()` only if you explicitly want the ranked memory items and will assemble the prompt yourself

The default recommendation is `context()`.
