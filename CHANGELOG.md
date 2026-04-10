# Changelog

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
