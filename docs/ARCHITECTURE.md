# Architecture

## Product Boundary

`telegram-agent-memory` is a Telegram-specific memory library.

The supported product path is:

- `remember(message, actor)` writes memory to files
- `context(message, actor)` builds reply context from `PROFILE` and relevant daily memory
- `recall()` remains a lower-level compatibility API

The package is intentionally not a generic memory platform.

## Storage Model

Files are the source of truth:

```text
.telegram-agent-memory/
  users/
    <userId>/
      PROFILE.md
      PROFILE.json
  groups/
    <groupId>/
      members/
        <userId>/
          INDEX.json
          memory/
            YYYY-MM-DD.md
            YYYY-MM-DD.json
```

`users/<userId>/PROFILE.*` stores stable cross-group profile memory. Daily memory remains under the group/member path so recent group context does not bleed across chats.

`INDEX.json` stores the local semantic index used to rank relevant memory during `context()`. It is internal implementation detail, not a public storage abstraction.

## Supported Surface

Consumers should rely on:

- the package root export in [src/index.ts](/Users/gongdongjie/Downloads/learn/src/index.ts)
- the Telegram implementation in [src/telegram/TelegramMemory.ts](/Users/gongdongjie/Downloads/learn/src/telegram/TelegramMemory.ts)
- the file-backed storage in [src/telegram/file-memory.ts](/Users/gongdongjie/Downloads/learn/src/telegram/file-memory.ts)
- the local index in [src/telegram/local-index.ts](/Users/gongdongjie/Downloads/learn/src/telegram/local-index.ts)

## Explicit Non-Goals

The following are not part of the supported product contract:

- external vector databases
- graph databases
- a generic multi-backend memory platform
- a framework-specific Telegram bot runtime

Some older modules still exist in the repository under `legacy/` as implementation history. They are not shipped through package exports, not covered by the default product test suite, and should not shape new product work.
