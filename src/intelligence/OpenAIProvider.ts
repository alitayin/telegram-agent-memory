import OpenAI from 'openai';
import type { LLMOptions, LLMProvider } from './types';
import type { MemoryLogger } from './logger';
import { formatLoggerError } from './logger';

export interface OpenAIProviderConfig {
  apiKey?: string;
  model?: string;
  baseURL?: string;
  headers?: Record<string, string>;
  logger?: MemoryLogger;
}

export class OpenAIProvider implements LLMProvider {
  private readonly client: OpenAI;
  private readonly defaultModel: string;
  private readonly logger?: MemoryLogger;

  constructor(config: OpenAIProviderConfig = {}) {
    this.client = new OpenAI({
      apiKey: config.apiKey || process.env.OPENAI_API_KEY,
      baseURL: config.baseURL,
      defaultHeaders: config.headers,
    });
    this.defaultModel = config.model || 'gpt-4o-mini';
    this.logger = config.logger;
  }

  async generate(prompt: string, options: LLMOptions = {}): Promise<string> {
    const model = options.model || this.defaultModel;
    const temperature = options.temperature ?? 0.3;
    const maxTokens = options.maxTokens || 1000;

    try {
      const completion = await this.client.chat.completions.create({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are a fact extraction system. Extract structured facts from user messages and return valid JSON.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature,
        max_tokens: maxTokens,
        response_format:
          options.responseFormat === 'json_object' ? { type: 'json_object' } : { type: 'text' },
      });

      return completion.choices[0]?.message?.content || '{}';
    } catch (error) {
      this.logger?.error?.('OpenAI API request failed.', {
        error: formatLoggerError(error),
        model,
      });
      throw new Error(
        `OpenAI generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }
}
