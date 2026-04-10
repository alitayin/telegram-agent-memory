# Release Guide

## Goal

Keep releases aligned with the actual Telegram product surface.

## Before You Tag

Run:

```bash
npm run release:check
```

This verifies:

- lint rules
- build output
- type safety
- product tests
- package contents through `npm pack --dry-run --cache .npm-cache`

## Versioning

Before a release:

1. Update `package.json` version.
2. Add a short entry to `CHANGELOG.md`.
3. Re-run `npm run release:check`.

## GitHub Release Flow

Suggested local flow:

```bash
git status --short
git tag v0.1.0
git push origin main
git push origin v0.1.0
```

Then create the GitHub release from the pushed tag.

## What Not To Release

Do not expand the package surface with:

- legacy generic-memory modules
- external vector database integrations
- graph database integrations
- framework-specific bot runtime code

If a change makes the package less Telegram-specific or less file-first, it should not ship by default.
