# Production Integration Checklist

这份清单假设你走的是默认产品路径，而不是手动组装底层模块。

目标是让你的 Telegram bot 以最少的步骤稳定接入 `Telegram Agent Memory`。

## 1. 准备依赖

确保你已经准备好：

- Telegram bot token
- OpenAI API key
- Qdrant
- 可写的 SQLite 路径

如果你需要图关系增强，再额外准备：

- Neo4j

## 2. 准备环境变量

最少需要：

```bash
TELEGRAM_BOT_TOKEN=...
OPENAI_API_KEY=sk-...
QDRANT_URL=http://localhost:6333
```

常用可选项：

```bash
OPENAI_MODEL=gpt-4o-mini
OPENAI_EMBEDDING_MODEL=text-embedding-3-small
QDRANT_API_KEY=
QDRANT_COLLECTION_NAME=telegram_memories
TELEGRAM_MEMORY_SQLITE_PATH=./data/telegram-memory.db
```

Neo4j 可选：

```bash
NEO4J_URI=neo4j://localhost:7687
NEO4J_USERNAME=neo4j
NEO4J_PASSWORD=secret
```

## 3. 统一 Telegram actor 映射

推荐固定成这一套：

- `userId = String(ctx.from.id)`
- `groupId = String(ctx.chat.id)`

不要一会儿用用户名，一会儿用 ID。

如果映射不一致，你会遇到：

- 写入成功但召回为空
- 同一用户的记忆被拆散
- 群作用域混乱

## 4. 初始化 memory

推荐优先使用：

```ts
const memory = await createTelegramMemoryFromEnv(
  {},
  {
    logger: console,
  }
);
```

如果你不用环境变量，再改成 `createTelegramMemory(...)`。

## 5. 启动前先跑 `preflight()`

启动流程建议：

```ts
const report = await memory.preflight();

if (!report.ok) {
  console.dir(report, { depth: null });
  throw new Error('Telegram memory preflight failed');
}
```

重点看：

- `config`
- `metadata`
- `qdrant`

如果这些项失败，而且 `fatal === true`，建议直接阻止启动。

## 6. 收到消息时写入记忆

推荐写法：

```ts
await memory.rememberTelegramMessage(messageText, {
  userId: String(ctx.from?.id ?? 'unknown'),
  groupId: String(ctx.chat?.id ?? 'unknown'),
  username: ctx.from?.username,
});
```

这一步内部会自动做：

- 事实提取
- 去重
- 冲突处理
- metadata 存储
- 向量写入

## 7. 回复前构建上下文

推荐优先用：

```ts
const context = await memory.buildPromptContext(userQuery, {
  userId,
  groupId,
  limit: 5,
});
```

然后把 `context.text` 拼进 prompt。

如果你想自己控制结果格式，再用 `recall()`。

## 8. 保留 logger

生产环境建议始终传入 `logger`。

最简单就是：

```ts
{ logger: console }
```

至少在初期接入时这样做，方便看：

- Qdrant 初始化问题
- OpenAI 提取问题
- preflight 结果

## 9. 运行时保留 `checkHealth()`

`preflight()` 适合启动前。

`checkHealth()` 更适合运行中做健康检查。

例如：

```ts
const health = await memory.checkHealth();
if (!health.ok) {
  console.error('memory health degraded', health);
}
```

## 10. 做好优雅退出

如果你用了长期运行的 bot 进程，建议在退出时销毁 manager：

```ts
process.once('SIGINT', () => memory.rawManager.destroy());
process.once('SIGTERM', () => memory.rawManager.destroy());
```

## 11. 出问题时先看哪几处

优先排查顺序：

1. actor 映射是否一致
2. `preflight()` 是否通过
3. Qdrant 是否真的可访问
4. SQLite 路径是否可写
5. OpenAI key / model / 网络是否正常

## 12. 推荐阅读顺序

新用户建议按这个顺序看：

1. [README.md](/Users/gongdongjie/Downloads/learn/README.md)
2. [PRODUCTION_CHECKLIST.md](/Users/gongdongjie/Downloads/learn/docs/PRODUCTION_CHECKLIST.md)
3. [FAQ.md](/Users/gongdongjie/Downloads/learn/docs/FAQ.md)
4. [TROUBLESHOOTING.md](/Users/gongdongjie/Downloads/learn/docs/TROUBLESHOOTING.md)
5. [examples/telegram-bot-product.ts](/Users/gongdongjie/Downloads/learn/examples/telegram-bot-product.ts)
