# Changelog

## 0.2.1 - 2026-04-11

- moved shared stable profile memory into a canonical `users/<userId>/PROFILE.*` layout
- kept daily memory and local recall indexes group-scoped under `groups/<groupId>/members/<userId>/`
- added compatibility coverage for migrating older group-scoped profile data into the shared user-scoped profile file
- updated the docs so the public file layout matches the actual cross-group memory model

## 0.2.0 - 2026-04-10

- added built-in support for Anthropic Claude as an LLM provider
- kept OpenAI-compatible and OpenRouter-style API support through configurable base URLs and headers
- switched the default semantic index embeddings to a built-in local embedding provider
- changed the default memory model so stable profile memory is shared across groups while daily memory stays group-specific
- tightened the engineering quality gate with ESLint, Prettier, `verify`, `release:check`, and GitHub CI
- improved release hygiene with a changelog, release guide, packaging checks, and clearer product-boundary docs

## 0.1.0 - 2026-04-10

- initial Telegram-focused public release
- file-first member memory with `remember()`, `context()`, and `recall()`
- local semantic index stored in `INDEX.json`
- fixture-based Telegram memory behavior tests
