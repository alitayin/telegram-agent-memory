# Telegram Agent Memory

一个给 Telegram bot 用的群成员长期记忆库。

它负责做四件事：
- 记住群成员说过的有价值信息
- 自动去重和处理冲突
- 从向量库召回相关记忆
- 在回复前构建可直接放进 prompt 的上下文

默认接入路径只有三步：

1. `createTelegramMemory(...)`
2. 收到消息时 `rememberTelegramMessage(...)`
3. 回复前 `buildPromptContext(...)`

## 5 分钟接入

### 1. 安装

```bash
npm install telegram-agent-memory better-sqlite3 @qdrant/js-client-rest openai
```

### 2. 初始化

```ts
import { createTelegramMemory } from 'telegram-agent-memory';

const memory = await createTelegramMemory({
  openai: {
    apiKey: process.env.OPENAI_API_KEY!,
  },
  qdrant: {
    url: process.env.QDRANT_URL!,
  },
  sqlite: {
    path: './data/telegram-memory.db',
  },
});
```

或者直接从环境变量初始化：

```ts
import { createTelegramMemoryFromEnv } from 'telegram-agent-memory';

const memory = await createTelegramMemoryFromEnv();
```

### 3. 用户发消息时写入记忆

```ts
await memory.rememberTelegramMessage('我喜欢喝咖啡', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
  username: 'alice',
});
```

### 4. 回复前召回记忆

```ts
const recalled = await memory.recall('这个用户喜欢什么饮料？', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
  limit: 5,
});
```

### 5. 构建 prompt 上下文

```ts
const context = await memory.buildPromptContext('回复前需要知道什么？', {
  userId: 'tg_user_123',
  groupId: 'tg_group_456',
});

console.log(context.text);
```

## 默认产品路径

默认你只需要记住 3 个方法：
- `rememberTelegramMessage(...)`
- `recall(...)`
- `buildPromptContext(...)`

其他能力比如 `getMemoryHistory()`、`deleteMemory()`、`updateMemory()` 是运维和高级用法。
如果你在生产环境里接入，推荐额外使用：
- `createTelegramMemoryFromEnv(...)`
- `checkHealth()`

## 配置原则

- `openai`：必须。用于 LLM 和 embedding。
- `qdrant`：必须。用于语义召回。
- `sqlite`：可选。默认 `./data/telegram-memory.db`。
- `neo4j`：可选。只有你需要实体关系图增强时才接。

最小配置：

```ts
const memory = await createTelegramMemory({
  openai: { apiKey: process.env.OPENAI_API_KEY! },
  qdrant: { url: process.env.QDRANT_URL! },
});
```

环境变量默认读取：

```bash
OPENAI_API_KEY=sk-...
QDRANT_URL=http://localhost:6333
QDRANT_API_KEY=
TELEGRAM_MEMORY_SQLITE_PATH=./data/telegram-memory.db

# 可选
NEO4J_URI=neo4j://localhost:7687
NEO4J_USERNAME=neo4j
NEO4J_PASSWORD=secret
```

如果配置不完整，启动会直接抛出用户可读的配置错误，而不是底层模块异常。

## 生产环境建议

- 初始化时给 `createTelegramMemory(...)` 传入 `logger`
- 启动后执行一次 `checkHealth()`
- 如果你启用了 Neo4j，可以打开启动健康检查

```ts
const memory = await createTelegramMemoryFromEnv(
  {},
  {
    logger: console,
  }
);

const health = await memory.checkHealth();
if (!health.ok) {
  throw new Error('Telegram memory health check failed');
}

const preflight = await memory.preflight();
if (!preflight.ok) {
  throw new Error('Telegram memory preflight failed');
}
```

## 高级路径

如果你确实需要自己组装底层模块，仍然可以直接使用：
- `import { IntelligentMemoryManager, OpenAIProvider, OpenAIEmbedding, SQLiteStore, QdrantStore, Neo4jStore } from 'telegram-agent-memory/advanced'`

但这不是推荐的首次接入方式。

## 适用场景

- Telegram 群成员长期记忆
- 用户偏好、身份信息、历史事实的持续积累
- 在 bot 回复前做长期记忆增强

## 当前限制

- 产品聚焦 Telegram 场景，不做通用多平台记忆框架
- 生产环境仍然需要你自己部署 Qdrant
- Neo4j 是可选增强，不是默认路径

## 更多文档

- [Quick Start](./QUICKSTART.md)
- [Production Checklist](./docs/PRODUCTION_CHECKLIST.md)
- [FAQ](./docs/FAQ.md)
- [Troubleshooting](./docs/TROUBLESHOOTING.md)
- [Telegram Bot Example](./examples/telegram-bot-product.ts)

## License

MIT
