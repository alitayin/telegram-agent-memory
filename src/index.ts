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
  TelegramMemoryStorageConfig,
  TelegramMemoryBehaviorConfig,
  TelegramMemoryConfig,
  TelegramMemoryConfigValidationIssue,
  TelegramMemoryFromEnvOptions,
  TelegramMemoryHealthReport,
  TelegramMemoryPreflightCheck,
  TelegramMemoryPreflightReport,
  TelegramRememberResult,
  TelegramRecallResult,
  TelegramPromptMemory,
  TelegramMemoryLogger,
  TelegramMemoryDependencies,
} from './telegram/TelegramMemory';
