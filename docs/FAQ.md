# FAQ

## What Is This Package?

It is a file-first long-term memory library for Telegram bots.

Default behavior:

- Use an LLM to extract worth-remembering information from incoming messages
- Write long-term member state into `PROFILE.md`
- Write recent events into `memory/YYYY-MM-DD.md`
- Build reply context from stable profile memory plus automatically recalled recent memory
- Share stable profile memory across groups for the same `userId` by default
- Keep daily memory scoped to the current group

## Do I Need an External Database?

No.

The default product path does not depend on any external database.

You only need:

- one supported LLM provider API key
- a local writable directory
- optional `whatToRemember`

## When Should I Not Use This Package?

This package is not a good fit if you need:

- a generic memory platform across many channels
- a centralized shared memory service for high-concurrency workloads
- an external vector database as the default architecture
- graph-database-driven entity memory as part of the supported product path

It is intentionally optimized for a Telegram-specific, file-first setup.

## Where Are Memory Files Stored?

By default:

```text
.telegram-agent-memory/
```

You can also set it with `dir` or the `TELEGRAM_MEMORY_DIR` environment variable.

## What Does the Directory Structure Look Like?

```text
users/<userId>/
  PROFILE.md
  PROFILE.json

groups/<groupId>/members/<userId>/
  INDEX.json
  memory/
    YYYY-MM-DD.md
    YYYY-MM-DD.json
```

The `users/<userId>/PROFILE.*` files are shared stable profile memory. Daily memory under `groups/<groupId>/members/<userId>/memory/` stays group-specific.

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

## Why Is `groupId` Still Required If Profile Memory Is Shared?

Because the library treats two kinds of memory differently:

- stable profile memory is shared across groups by default
- recent daily memory remains group-specific

That means the bot can remember who someone is across groups without mixing one group's recent situation into another group's context.

If you really want fully group-isolated profiles, set `TELEGRAM_MEMORY_SHARE_PROFILE_ACROSS_GROUPS=false`.

## Does It Support OpenRouter or Claude?

Built in:

- OpenAI directly
- OpenAI-compatible APIs through `OPENAI_BASE_URL`
- OpenRouter-style usage, including optional `HTTP-Referer` and `X-Title` headers
- direct Anthropic Claude API usage through `TELEGRAM_MEMORY_LLM_PROVIDER=anthropic`

Embeddings are local by default.
If you want remote embeddings from an OpenAI-compatible provider, set `OPENAI_EMBEDDING_MODEL`.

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
