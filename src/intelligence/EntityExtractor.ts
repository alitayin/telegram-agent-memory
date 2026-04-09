/**
 * Entity Extractor - Extracts entities from text using LLM
 */

import { v4 as uuidv4 } from 'uuid';
import {
  Entity,
  EntityExtractionResult,
  EntityExtractorConfig,
  LLMProvider,
  EntityType
} from './types';
import type { MemoryLogger } from './logger';
import { formatLoggerError } from './logger';

/**
 * Entity Extractor class
 */
export class EntityExtractor {
  private llm?: LLMProvider;
  private mockMode: boolean;
  private language: string;
  private logger?: MemoryLogger;

  constructor(config: EntityExtractorConfig = {}) {
    this.llm = config.llm;
    this.mockMode = config.mockMode || false;
    this.language = config.language || 'zh';
    this.logger = config.logger;
  }

  /**
   * Extract entities from text
   */
  async extract(text: string): Promise<EntityExtractionResult> {
    const startTime = Date.now();

    if (this.mockMode) {
      return this.mockExtract(text, startTime);
    }

    if (!this.llm) {
      throw new Error('LLM provider is required for entity extraction');
    }

    try {
      const prompt = this.buildPrompt(text);
      const response = await this.llm.generate(prompt, {
        temperature: 0.3,
        maxTokens: 1500,
        responseFormat: 'json_object'
      });

      const parsed = JSON.parse(response);
      const entities = this.parseEntities(parsed.entities || []);

      return {
        entities,
        text,
        processingTime: Date.now() - startTime
      };
    } catch (error) {
      this.logger?.error?.('Entity extraction failed.', {
        error: formatLoggerError(error),
      });
      return {
        entities: [],
        text,
        processingTime: Date.now() - startTime
      };
    }
  }

  /**
   * Build extraction prompt
   */
  private buildPrompt(text: string): string {
    if (this.language === 'zh') {
      return `从以下文本中提取实体。识别以下类型的实体：
- Person（人物）
- Organization（组织/公司）
- Location（地点）
- Event（事件）
- Product（产品）

文本：${text}

返回 JSON 格式：
{
  "entities": [
    {
      "type": "Person",
      "name": "实体名称",
      "properties": {}
    }
  ]
}`;
    } else {
      return `Extract entities from the following text. Identify these entity types:
- Person
- Organization
- Location
- Event
- Product

Text: ${text}

Return JSON format:
{
  "entities": [
    {
      "type": "Person",
      "name": "entity name",
      "properties": {}
    }
  ]
}`;
    }
  }

  /**
   * Parse entities from LLM response
   */
  private parseEntities(rawEntities: any[]): Entity[] {
    return rawEntities
      .filter(e => e.type && e.name)
      .map(e => ({
        id: uuidv4(),
        type: e.type as EntityType,
        name: e.name,
        properties: e.properties || {}
      }));
  }

  /**
   * Mock extraction for testing
   */
  private mockExtract(text: string, startTime: number): EntityExtractionResult {
    const entities: Entity[] = [];

    // Simple pattern matching for demo
    if (text.includes('Alice') || text.includes('张三')) {
      entities.push({
        id: uuidv4(),
        type: 'Person',
        name: text.includes('Alice') ? 'Alice' : '张三',
        properties: {}
      });
    }

    if (text.includes('Google') || text.includes('谷歌')) {
      entities.push({
        id: uuidv4(),
        type: 'Organization',
        name: text.includes('Google') ? 'Google' : '谷歌',
        properties: {}
      });
    }

    if (text.includes('旧金山') || text.includes('San Francisco')) {
      entities.push({
        id: uuidv4(),
        type: 'Location',
        name: text.includes('旧金山') ? '旧金山' : 'San Francisco',
        properties: {}
      });
    }

    if (text.includes('北京')) {
      entities.push({
        id: uuidv4(),
        type: 'Location',
        name: '北京',
        properties: {}
      });
    }

    return {
      entities,
      text,
      processingTime: Date.now() - startTime
    };
  }
}
