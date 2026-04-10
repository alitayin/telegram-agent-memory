import type { LLMOptions, LLMProvider } from '../../src/intelligence/types';
import type { TelegramEmbeddingProvider } from '../../src/telegram/local-index';

function embedText(text: string, dimensions: number): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 1);
  if (tokens.length === 0) {
    return vector;
  }

  for (const token of tokens) {
    let hash = 0;
    for (let index = 0; index < token.length; index += 1) {
      hash = (hash * 31 + token.charCodeAt(index)) >>> 0;
    }
    vector[hash % dimensions] += 1;
  }

  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    return vector;
  }

  return vector.map((value) => value / norm);
}

export class MockLLMProvider implements LLMProvider {
  async generate(prompt: string, options?: LLMOptions): Promise<string> {
    if (options?.responseFormat === 'json_object') {
      const messageMatch = prompt.match(/User Message:\s*"([\s\S]*?)"/);
      const telegramMessageMatch = prompt.match(/message:\s*"([\s\S]*?)"/);
      const text = messageMatch?.[1]?.trim() ?? telegramMessageMatch?.[1]?.trim() ?? prompt.trim();
      const lowerText = text.toLowerCase();
      const profileFacts =
        text.length === 0
          ? []
          : [
              {
                kind: 'profile',
                summary: text.length > 24 ? text.slice(0, 24) : text,
                content: text,
                category:
                  lowerText.includes('coffee') || text.includes('咖啡')
                    ? 'beverage'
                    : lowerText.includes('beijing') ||
                        lowerText.includes('shanghai') ||
                        text.includes('北京') ||
                        text.includes('上海')
                      ? 'location'
                      : lowerText.includes('work') || text.includes('工作')
                        ? 'work'
                        : 'other',
                importance: 0.8,
                confidence: 0.95,
                tags: lowerText.includes('coffee') || text.includes('咖啡') ? ['coffee'] : [],
              },
            ];
      return JSON.stringify({
        should_store: profileFacts.length > 0,
        profile_facts: profileFacts,
        daily_facts:
          lowerText.includes('today') ||
          lowerText.includes('yesterday') ||
          text.includes('今天') ||
          text.includes('昨天')
            ? profileFacts.map((fact) => ({
                ...fact,
                kind: 'daily',
              }))
            : [],
      });
    }

    return JSON.stringify({
      is_duplicate: false,
      confidence: 0.2,
      reasoning: 'Mock response',
    });
  }
}

export class MockTelegramEmbeddingProvider implements TelegramEmbeddingProvider {
  readonly model = 'mock-embedding-1';
  private readonly dimensions = 32;

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => embedText(text, this.dimensions));
  }
}
