/**
 * Fact Extractor - Extracts structured facts from conversations
 */

import {
  FactExtractorConfig,
  ExtractionOptions,
  ExtractionResult,
  ExtractedFact,
  FactType,
  FactCategory,
  LLMProvider
} from './types';
import type { MemoryLogger } from './logger';
import { formatLoggerError } from './logger';

/**
 * FactExtractor class
 * Extracts valuable structured facts from conversation messages
 */
export class FactExtractor {
  private llm?: LLMProvider;
  private mockMode: boolean;
  private language: string;
  private minImportance: number;
  private enableBatch: boolean;
  private logger?: MemoryLogger;

  constructor(config: FactExtractorConfig = {}) {
    this.llm = config.llm;
    this.mockMode = config.mockMode || false;
    this.language = config.language || 'auto';
    this.minImportance = config.minImportance || 0.3;
    this.enableBatch = config.enableBatch !== false;
    this.logger = config.logger;
  }

  /**
   * Extract facts from a single message
   */
  async extract(
    message: string,
    options: ExtractionOptions = {}
  ): Promise<ExtractionResult> {
    const startTime = Date.now();

    // 1. Check if message has value
    if (!this.hasValue(message)) {
      return {
        facts: [],
        hasValue: false,
        originalMessage: message,
        processingTime: Date.now() - startTime
      };
    }

    // 2. Extract facts
    const facts = this.mockMode
      ? await this.mockExtract(message, options)
      : await this.llmExtract(message, options);

    // 3. Filter by importance
    const minImportance = options.minImportance !== undefined ? options.minImportance : this.minImportance;
    const filteredFacts = facts.filter(f => f.importance >= minImportance);

    return {
      facts: filteredFacts,
      hasValue: filteredFacts.length > 0,
      originalMessage: message,
      processingTime: Date.now() - startTime
    };
  }

  /**
   * Extract facts from multiple messages (batch processing)
   */
  async extractBatch(
    messages: string[],
    options: ExtractionOptions = {}
  ): Promise<ExtractionResult[]> {
    if (!this.enableBatch) {
      // Process sequentially
      const results: ExtractionResult[] = [];
      for (const message of messages) {
        results.push(await this.extract(message, options));
      }
      return results;
    }

    // Process in parallel
    return Promise.all(
      messages.map(message => this.extract(message, options))
    );
  }

  /**
   * Check if message has value (not trivial)
   */
  hasValue(message: string): boolean {
    if (!message || message.trim().length === 0) {
      return false;
    }

    const trimmed = message.trim();

    // Trivial patterns to filter out
    const trivialPatterns = [
      // Greetings
      /^(hi|hello|hey|你好|嗨|哈喽)$/i,
      // Acknowledgments
      /^(ok|okay|好的|明白|收到|知道了|嗯|嗯嗯)$/i,
      // Laughter
      /^(哈哈|呵呵|嘿嘿|嘻嘻|haha|hehe|lol)+$/i,
      // Emojis only
      /^[\u{1F300}-\u{1F9FF}]{1,5}$/u,
      // Farewells
      /^(bye|goodbye|再见|拜拜|88)$/i,
      // Single characters
      /^.$/,
      // Question marks only
      /^\?+$/,
    ];

    // Check against patterns
    for (const pattern of trivialPatterns) {
      if (pattern.test(trimmed)) {
        return false;
      }
    }

    // Too short (less than 3 characters)
    if (trimmed.length < 3) {
      return false;
    }

    return true;
  }

  /**
   * LLM-based fact extraction
   */
  private async llmExtract(
    message: string,
    options: ExtractionOptions
  ): Promise<ExtractedFact[]> {
    if (!this.llm) {
      throw new Error('LLM provider is required for extraction. Use mockMode for testing.');
    }

    const prompt = this.buildExtractionPrompt(message, options);

    try {
      const response = await this.llm.generate(prompt, {
        temperature: 0.3,
        responseFormat: 'json_object',
        maxTokens: 1000
      });

      const parsed = JSON.parse(response);
      return this.validateAndNormalize(parsed.facts || []);
    } catch (error) {
      this.logger?.error?.('LLM extraction failed.', {
        error: formatLoggerError(error),
      });
      return [];
    }
  }

  /**
   * Build extraction prompt for LLM
   */
  private buildExtractionPrompt(
    message: string,
    options: ExtractionOptions
  ): string {
    return `You are a fact extraction system. Extract structured facts from the user message.

User Message: "${message}"

Extract facts in the following format:
{
  "facts": [
    {
      "type": "preference|fact|entity|event|relationship|procedural",
      "content": "extracted fact in original language",
      "category": "location|food|beverage|hobby|work|personal|relationship|health|other",
      "importance": 0.0-1.0,
      "confidence": 0.0-1.0
    }
  ]
}

Rules:
1. Extract only meaningful facts, not greetings or trivial content
2. Keep the original language of the fact
3. Be concise - extract the core information
4. Assign importance based on how useful this information is for future conversations
5. Types:
   - preference: likes/dislikes ("喜欢咖啡", "不吃辣")
   - fact: general information ("在北京", "是程序员")
   - entity: named entities ("叫张三", "公司是Google")
   - event: events ("昨天开会", "明天出差")
   - relationship: social connections ("John是同事")
   - procedural: how-to knowledge ("如何做某事")

Examples:
Input: "我喜欢喝咖啡，但不吃辣"
Output: {
  "facts": [
    {"type": "preference", "content": "喜欢喝咖啡", "category": "beverage", "importance": 0.7, "confidence": 0.95},
    {"type": "preference", "content": "不吃辣", "category": "food", "importance": 0.8, "confidence": 0.95}
  ]
}

Input: "我在北京工作，是一名软件工程师"
Output: {
  "facts": [
    {"type": "fact", "content": "在北京工作", "category": "location", "importance": 0.8, "confidence": 0.9},
    {"type": "fact", "content": "是软件工程师", "category": "work", "importance": 0.9, "confidence": 0.9}
  ]
}

Now extract facts from the user message above. Return only valid JSON.`;
  }

  /**
   * Mock extraction for testing (rule-based)
   */
  private async mockExtract(
    message: string,
    options: ExtractionOptions
  ): Promise<ExtractedFact[]> {
    const facts: ExtractedFact[] = [];
    const lower = message.toLowerCase();

    // Preference patterns
    if (lower.includes('喜欢') || lower.includes('like')) {
      facts.push({
        type: 'preference',
        content: message,
        category: this.guessCategory(message),
        importance: 0.7,
        confidence: 0.8
      });
    }

    // Location patterns
    if (lower.includes('在') && (lower.includes('工作') || lower.includes('住'))) {
      facts.push({
        type: 'fact',
        content: message,
        category: 'location',
        importance: 0.8,
        confidence: 0.75
      });
    }

    // Name patterns
    if (lower.includes('叫') || lower.includes('名字') || lower.includes('我是')) {
      facts.push({
        type: 'entity',
        content: message,
        category: 'personal',
        importance: 0.9,
        confidence: 0.85
      });
    }

    // Work patterns
    if (lower.includes('工作') || lower.includes('公司') || lower.includes('职业')) {
      facts.push({
        type: 'fact',
        content: message,
        category: 'work',
        importance: 0.85,
        confidence: 0.8
      });
    }

    // If no patterns matched but has value, create a generic fact
    if (facts.length === 0) {
      facts.push({
        type: 'fact',
        content: message,
        category: 'other',
        importance: 0.5,
        confidence: 0.6
      });
    }

    return facts;
  }

  /**
   * Guess category from message content
   */
  private guessCategory(message: string): FactCategory {
    const lower = message.toLowerCase();

    if (lower.includes('咖啡') || lower.includes('茶') || lower.includes('drink')) {
      return 'beverage';
    }
    if (lower.includes('吃') || lower.includes('食物') || lower.includes('food')) {
      return 'food';
    }
    if (lower.includes('住') || lower.includes('在') || lower.includes('location')) {
      return 'location';
    }
    if (lower.includes('工作') || lower.includes('公司') || lower.includes('work')) {
      return 'work';
    }
    if (lower.includes('爱好') || lower.includes('喜欢') || lower.includes('hobby')) {
      return 'hobby';
    }

    return 'other';
  }

  /**
   * Validate and normalize extracted facts
   */
  private validateAndNormalize(facts: any[]): ExtractedFact[] {
    const validTypes: FactType[] = ['preference', 'fact', 'entity', 'event', 'relationship', 'procedural'];
    const validCategories: FactCategory[] = ['location', 'food', 'beverage', 'hobby', 'work', 'personal', 'relationship', 'health', 'other'];

    return facts
      .filter(fact => {
        return (
          fact &&
          typeof fact.content === 'string' &&
          fact.content.trim().length > 0 &&
          validTypes.includes(fact.type) &&
          validCategories.includes(fact.category) &&
          typeof fact.importance === 'number' &&
          !isNaN(fact.importance)
        );
      })
      .map(fact => ({
        type: fact.type,
        content: fact.content.trim(),
        category: fact.category,
        importance: Math.max(0, Math.min(1, fact.importance)),
        confidence: fact.confidence !== undefined
          ? Math.max(0, Math.min(1, fact.confidence))
          : 0.8,
        metadata: fact.metadata || {}
      }));
  }
}
