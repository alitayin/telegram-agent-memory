# Troubleshooting

## 启动时报配置错误

现象：

- `Invalid TelegramMemory configuration`
- `OpenAI API key is required`
- `Qdrant URL is required`

处理：

- 检查 `OPENAI_API_KEY`
- 检查 `QDRANT_URL`
- 如果使用代码配置，检查 `createTelegramMemory(...)` 传入对象

## `preflight()` 失败

现象：

- `preflight.ok === false`

处理顺序：

1. 看 `checks` 里哪些项 `fatal === true`
2. 优先修 `config`
3. 再修 `metadata`
4. 再修 `qdrant`

建议直接打印：

```ts
const report = await memory.preflight();
console.dir(report, { depth: null });
```

## Qdrant 初始化失败

现象：

- `Failed to initialize Qdrant for TelegramMemory`
- `qdrant` 检查失败

常见原因：

- `QDRANT_URL` 错误
- API key 错误
- collection 权限不足
- 服务没启动

处理：

- 先确认 Qdrant 服务可访问
- 再确认 URL/API key
- 再确认 collection 配置是否一致

## OpenAI 提取失败

现象：

- `OpenAI generation failed`
- 写入记忆时被跳过

常见原因：

- `OPENAI_API_KEY` 错误
- 网络不可达
- base URL 配错
- 模型名不可用

处理：

- 先开 `logger`
- 再检查 key、模型和网络

## metadata store 检查失败

现象：

- `Metadata store check failed`

常见原因：

- SQLite 文件路径不可写
- 上层目录不存在
- 文件被锁

处理：

- 确认 `TELEGRAM_MEMORY_SQLITE_PATH`
- 确认目录存在
- 确认当前进程有写权限

## 写入成功但召回为空

常见原因：

- `userId` 不一致
- `groupId` 不一致
- query 和历史记忆语义不相关
- 你在错误的群作用域里搜索

处理：

- 检查 Telegram actor 映射
- 用同一用户、同一群做写入和搜索
- 先试一个非常接近原句的 query

## Neo4j 失败了要不要阻止启动

默认不一定要。

如果你的产品主路径只依赖向量召回，那么 Neo4j 可以视为增强层。

建议：

- Neo4j 失败时记录日志
- 只有你的业务明确依赖图关系时，才把它当 fatal
