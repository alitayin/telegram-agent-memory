# FAQ

这份 FAQ 只回答产品路径里的问题，默认你使用的是：

- `createTelegramMemory(...)`
- `createTelegramMemoryFromEnv(...)`
- `rememberTelegramMessage(...)`
- `recall(...)`
- `buildPromptContext(...)`
- `preflight()`
- `checkHealth()`

## 这个库到底是什么

它是一个给 Telegram bot 用的长期记忆库。

它的目标不是做通用 memory framework，而是帮助你的 bot：

- 记住群成员说过的有价值信息
- 在后续对话里召回相关记忆
- 把记忆整理成可直接放进 prompt 的上下文

## 我到底应该传什么 `userId` 和 `groupId`

推荐映射：

- `userId`：Telegram 用户 ID，例如 `ctx.from.id`
- `groupId`：Telegram chat ID，例如 `ctx.chat.id`

这两个值决定了记忆的作用域。

- 同一个 `userId` 不同 `groupId`：表示同一用户在不同群里的记忆隔离
- 同一个 `groupId` 不同 `userId`：表示同一群里不同成员的记忆隔离

## 为什么我已经写入记忆了，但 `recall()` 没结果

先检查这几件事：

- 写入时和搜索时用的是不是同一个 `userId`
- 写入时和搜索时用的是不是同一个 `groupId`
- `preflight()` 里的 `qdrant` 是否正常
- 你的 query 是否真的和过去记忆语义相关
- `limit` 是否太小

如果只是想确认是否写进去了，可以先查：

```ts
const stats = await memory.getUserMemoryStats(userId);
```

## `preflight()` 和 `checkHealth()` 有什么区别

`preflight()` 更适合启动时跑一次。

它会检查：

- 配置是否完整
- metadata store 是否可访问
- Qdrant 是否可访问
- Neo4j 是否可访问或被跳过

`checkHealth()` 更像轻量存活检查。

它主要检查：

- Qdrant
- Neo4j

建议：

- 启动时先跑 `preflight()`
- 运行中定期或按需跑 `checkHealth()`

## `preflight()` 里什么叫 `fatal`

`fatal: true` 表示这个检查失败时，建议直接阻止服务启动。

典型情况：

- 配置缺失
- metadata store 不可用
- Qdrant 不可用

`fatal: false` 表示它是可选增强或当前被跳过。

典型情况：

- Neo4j 没配
- 某个非关键诊断当前不可用

## OpenAI 需要配置什么

最少需要：

```bash
OPENAI_API_KEY=sk-...
```

可选：

```bash
OPENAI_MODEL=gpt-4o-mini
OPENAI_EMBEDDING_MODEL=text-embedding-3-small
OPENAI_BASE_URL=
```

如果 key 错误、网络不可达，通常会看到：

- `OpenAI generation failed`
- 提取失败
- 启动后写入记忆时报错或跳过

## Qdrant 为什么是必须的

当前产品路径里，Qdrant 是默认语义召回后端。

也就是说：

- 记忆写入后会带 embedding
- 搜索时主要靠向量召回

所以它不是可选装饰，而是主链路的一部分。

最少需要：

```bash
QDRANT_URL=http://localhost:6333
```

可选：

```bash
QDRANT_API_KEY=
QDRANT_COLLECTION_NAME=telegram_memories
QDRANT_VECTOR_SIZE=1536
```

## Neo4j 是不是必须的

不是。

Neo4j 只用于图增强搜索和关系能力。

如果你没配 Neo4j：

- 默认记忆产品仍然可以正常工作
- 只是不会有图关系增强

## SQLite 是干什么的

SQLite 用来保存 metadata。

包括：

- 记忆文本
- 用户和群组作用域
- 类型、重要性、时间等元数据

默认路径：

```bash
./data/telegram-memory.db
```

也可以通过环境变量改：

```bash
TELEGRAM_MEMORY_SQLITE_PATH=./data/telegram-memory.db
```

如果 `preflight()` 报 metadata 失败，优先检查：

- 文件路径是否可写
- 目录是否存在
- 是否被其他进程锁住

## 推荐的启动方式是什么

推荐流程：

1. `createTelegramMemory(...)` 或 `createTelegramMemoryFromEnv()`
2. `preflight()`
3. 如果 `preflight.ok === false`，直接阻止启动
4. Bot 开始收消息
5. 收到消息后 `rememberTelegramMessage(...)`
6. 回复前 `buildPromptContext(...)`

## 回复前应该用 `recall()` 还是 `buildPromptContext()`

如果你要自己控制 prompt 结构，用 `recall()`。

如果你想直接得到可拼接的上下文字符串，用 `buildPromptContext()`。

推荐默认用 `buildPromptContext()`，因为它更接近产品路径。

## 为什么日志里会提示某些检查被 skipped

这是正常的。

例如：

- 你没有配置 Neo4j
- 你注入的是自定义 store，但没有额外诊断能力

这不一定代表故障，只表示该项没有被执行成“硬检查”。

## 生产环境建议

- 启动时传 `logger`
- 启动时跑一次 `preflight()`
- 运行时保留 `checkHealth()`
- 统一固定 `userId/groupId` 映射方式
- 明确你的 Qdrant collection 名称

## 什么时候该用 `advanced`

只有当你明确想自己组装这些底层模块时，再走：

```ts
import { IntelligentMemoryManager, OpenAIProvider, OpenAIEmbedding, SQLiteStore, QdrantStore } from 'telegram-agent-memory/advanced';
```

否则默认还是直接用产品入口。
