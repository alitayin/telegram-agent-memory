// Product-facing exports for the Telegram intelligent memory package.

export {
  TelegramMemory,
  createTelegramMemory,
  createTelegramMemoryFromEnv,
  validateTelegramMemoryConfig,
  assertValidTelegramMemoryConfig,
  telegramMemoryConfigFromEnv,
  TelegramMemoryConfigError,
} from './telegram/TelegramMemory';
export type {
  TelegramActor,
  TelegramRecallOptions,
  TelegramPromptContextOptions,
  TelegramMemoryOpenAIConfig,
  TelegramMemorySQLiteConfig,
  TelegramMemoryQdrantConfig,
  TelegramMemoryConfig,
  TelegramMemoryConfigValidationIssue,
  TelegramMemoryFromEnvOptions,
  TelegramMemoryHealthReport,
  TelegramMemoryPreflightCheck,
  TelegramMemoryPreflightReport,
  TelegramMemoryLogger,
  TelegramMemoryDependencies,
} from './telegram/TelegramMemory';
