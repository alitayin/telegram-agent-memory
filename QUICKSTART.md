# Quick Start

这是推荐的默认产品路径。

你只需要做三件事：

1. 初始化 `memory`
2. 收到消息时写入记忆
3. 回复前构建长期记忆上下文

## 1. 安装

```bash
npm install telegram-agent-memory better-sqlite3 @qdrant/js-client-rest openai
```

## 2. 配置环境变量

最少需要：

```bash
OPENAI_API_KEY=sk-...
QDRANT_URL=http://localhost:6333
```

常用可选项：

```bash
OPENAI_MODEL=gpt-4o-mini
OPENAI_EMBEDDING_MODEL=text-embedding-3-small
QDRANT_API_KEY=
TELEGRAM_MEMORY_SQLITE_PATH=./data/telegram-memory.db
```

如果你需要图增强，再配置：

```bash
NEO4J_URI=neo4j://localhost:7687
NEO4J_USERNAME=neo4j
NEO4J_PASSWORD=secret
```

## 3. 初始化

```ts
import { createTelegramMemoryFromEnv } from 'telegram-agent-memory';

const memory = await createTelegramMemoryFromEnv(
  {},
  {
    logger: console,
  }
);
```

## 4. 启动前检查

```ts
const preflight = await memory.preflight();

if (!preflight.ok) {
  console.dir(preflight, { depth: null });
  throw new Error('Telegram memory preflight failed');
}
```

## 5. 用户发消息时写入记忆

```ts
await memory.rememberTelegramMessage('我喜欢喝咖啡', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
  username: 'alice',
});
```

## 6. 回复前构建上下文

```ts
const context = await memory.buildPromptContext('这个用户喜欢什么饮料？', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
  limit: 5,
});

console.log(context.text);
```

## 7. Telegram actor 映射

推荐固定成这一套：

- `userId = String(ctx.from.id)`
- `groupId = String(ctx.chat.id)`

写入和召回必须保持一致。

## 8. 推荐继续看

- [README.md](./README.md)
- [Production Checklist](./docs/PRODUCTION_CHECKLIST.md)
- [FAQ](./docs/FAQ.md)
- [Troubleshooting](./docs/TROUBLESHOOTING.md)
- [Telegram Bot Example](./examples/telegram-bot-product.ts)
