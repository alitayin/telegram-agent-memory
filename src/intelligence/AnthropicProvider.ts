import type { MemoryLogger } from './logger';
import { formatLoggerError } from './logger';
import type { LLMOptions, LLMProvider } from './types';

const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
const DEFAULT_ANTHROPIC_MODEL = 'claude-3-5-haiku-latest';
const DEFAULT_ANTHROPIC_VERSION = '2023-06-01';

type AnthropicMessageResponse = {
  content?: Array<{
    type: string;
    text?: string;
  }>;
  error?: {
    message?: string;
  };
};

export interface AnthropicProviderConfig {
  apiKey?: string;
  model?: string;
  baseURL?: string;
  headers?: Record<string, string>;
  anthropicVersion?: string;
  logger?: MemoryLogger;
}

export class AnthropicProvider implements LLMProvider {
  private readonly apiKey?: string;
  private readonly baseURL: string;
  private readonly defaultModel: string;
  private readonly headers?: Record<string, string>;
  private readonly anthropicVersion: string;
  private readonly logger?: MemoryLogger;

  constructor(config: AnthropicProviderConfig = {}) {
    this.apiKey = config.apiKey || process.env.ANTHROPIC_API_KEY;
    this.baseURL = (config.baseURL || DEFAULT_ANTHROPIC_BASE_URL).replace(/\/+$/, '');
    this.defaultModel = config.model || DEFAULT_ANTHROPIC_MODEL;
    this.headers = config.headers;
    this.anthropicVersion = config.anthropicVersion || DEFAULT_ANTHROPIC_VERSION;
    this.logger = config.logger;
  }

  async generate(prompt: string, options: LLMOptions = {}): Promise<string> {
    const model = options.model || this.defaultModel;
    const temperature = options.temperature ?? 0.3;
    const maxTokens = options.maxTokens || 1000;

    try {
      const response = await fetch(`${this.baseURL}/v1/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey ?? '',
          'anthropic-version': this.anthropicVersion,
          ...this.headers,
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature,
          system:
            options.responseFormat === 'json_object'
              ? 'You are a fact extraction system. Return strict valid JSON only.'
              : 'You are a fact extraction system.',
          messages: [
            {
              role: 'user',
              content: prompt,
            },
          ],
        }),
      });

      const payload = (await response.json()) as AnthropicMessageResponse;
      if (!response.ok) {
        throw new Error(
          payload.error?.message || `Anthropic request failed with status ${response.status}`,
        );
      }

      return (
        payload.content
          ?.filter((block) => block.type === 'text' && typeof block.text === 'string')
          .map((block) => block.text)
          .join('\n')
          .trim() || '{}'
      );
    } catch (error) {
      this.logger?.error?.('Anthropic API request failed.', {
        error: formatLoggerError(error),
        model,
      });
      throw new Error(
        `Anthropic generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }
}
