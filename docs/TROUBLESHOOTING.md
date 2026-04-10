# Troubleshooting

## Configuration Error on Startup

Common causes:

- the selected provider API key is missing
- `TELEGRAM_MEMORY_DIR` is an empty string

## `preflight()` Failed

Check these first:

- `config`
- `storage`
- `llm`

Recommended debug snippet:

```ts
const report = await memory.preflight();
console.dir(report, { depth: null });
```

## Storage Directory Is Not Writable

Symptoms:

- the `storage` check fails
- writing memory throws an error

Fixes:

- confirm that `TELEGRAM_MEMORY_DIR` is writable
- confirm that the parent directory exists
- confirm that the directory is not mounted read-only

## LLM Extraction Failed

Symptoms:

- memory extraction is skipped
- provider-related errors appear in logs

Fixes:

- check `TELEGRAM_MEMORY_LLM_PROVIDER`
- check the matching provider API key and model
- check network access or proxy settings

## Memory Was Written but Recall Is Empty

Common causes:

- `userId` does not match
- `groupId` does not match
- the original message did not produce memory facts
- the local index is stale because a previous embedding refresh failed
- the current message is not similar enough to any recent daily memory

Fixes:

- retry with the same user and the same group
- confirm the saved content exists in `PROFILE.md` or the daily memory files
- confirm `INDEX.json` exists for that member
- check logs for embedding or local index refresh warnings
