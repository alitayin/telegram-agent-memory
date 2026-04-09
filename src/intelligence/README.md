# Intelligence Module

这个目录现在只服务于 `IntelligentMemoryManager` 这条智能主线。

它不是一个独立的“多模式实验区”，也不再推荐以 `mockMode` 或基础 fallback 的方式作为产品接入路径。

## 模块职责

- `FactExtractor`
  从 Telegram 用户消息中提取高价值长期事实。
- `ConflictResolver`
  处理新事实与旧记忆之间的冲突。
- `DeduplicationEngine`
  合并重复或高度相似的记忆。
- `LifecycleManager`
  负责重要性、访问统计和过期清理。
- `EntityExtractor` / `RelationshipExtractor`
  为可选的图谱增强提供实体和关系抽取。
- `GraphMemoryManager`
  关系图增强模块，不是主入口。
- `IntelligentMemoryManager`
  唯一正式主入口。

## 当前产品约束

正式运行时要求显式提供：

- `llm`
- `vectorEngine`
- `vectorStore`
- `metadataStore`

其中：

- `graphStore` 可选
- 不再推荐 `new IntelligentMemoryManager({})`
- 不再推荐“无向量库 / 无 LLM”接入

## 推荐接入方式

```ts
import { IntelligentMemoryManager } from './IntelligentMemoryManager';
import { OpenAIProvider } from './OpenAIProvider';
import { OpenAIEmbedding } from '../vector/OpenAIEmbedding';
import { SQLiteStore } from '../storage/SQLiteStore';
import { QdrantStore } from '../storage/QdrantStore';

const metadataStore = new SQLiteStore({ dbPath: './data/memories.db' });
const vectorStore = new QdrantStore({
  url: process.env.QDRANT_URL!,
  collectionName: 'telegram_memories',
  vectorSize: 1536,
});
await vectorStore.initialize();

const manager = new IntelligentMemoryManager({
  llm: new OpenAIProvider({ apiKey: process.env.OPENAI_API_KEY! }),
  vectorEngine: new OpenAIEmbedding({ apiKey: process.env.OPENAI_API_KEY! }),
  metadataStore,
  vectorStore,
});
```

## Telegram Bot 主流程

```ts
await manager.add(messageText, { userId, sessionId });
const { text } = await manager.buildContext(messageText, { userId, sessionId });
```

然后把 `text` 拼进你自己的 LLM prompt。

## 说明

- 如果你在看这个目录，是为了理解智能记忆链路，而不是为了选择另一套产品入口。
- 统一对外入口请参考 [README.md](/Users/gongdongjie/Downloads/learn/README.md) 和 [QUICKSTART.md](/Users/gongdongjie/Downloads/learn/QUICKSTART.md)。
