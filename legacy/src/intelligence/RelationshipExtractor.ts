/**
 * Relationship Extractor - Extracts relationships between entities from text using LLM
 */

import { v4 as uuidv4 } from 'uuid';
import {
  Entity,
  Relationship,
  RelationshipExtractionResult,
  RelationshipExtractorConfig,
  LLMProvider,
  EntityType
} from './types';
import type { MemoryLogger } from './logger';
import { formatLoggerError } from './logger';

/**
 * Relationship Extractor class
 */
export class RelationshipExtractor {
  private llm?: LLMProvider;
  private mockMode: boolean;
  private language: string;
  private logger?: MemoryLogger;

  constructor(config: RelationshipExtractorConfig = {}) {
    this.llm = config.llm;
    this.mockMode = config.mockMode || false;
    this.language = config.language || 'zh';
    this.logger = config.logger;
  }

  /**
   * Extract relationships and entities from text
   */
  async extract(text: string): Promise<RelationshipExtractionResult> {
    const startTime = Date.now();

    if (this.mockMode) {
      return this.mockExtract(text, startTime);
    }

    if (!this.llm) {
      throw new Error('LLM provider is required for relationship extraction');
    }

    try {
      const prompt = this.buildPrompt(text);
      const response = await this.llm.generate(prompt, {
        temperature: 0.3,
        maxTokens: 2000,
        responseFormat: 'json_object'
      });

      const parsed = JSON.parse(response);
      const entities = this.parseEntities(parsed.entities || []);
      const relationships = this.parseRelationships(parsed.relationships || [], entities);

      return {
        entities,
        relationships,
        text,
        processingTime: Date.now() - startTime
      };
    } catch (error) {
      this.logger?.error?.('Relationship extraction failed.', {
        error: formatLoggerError(error),
      });
      return {
        entities: [],
        relationships: [],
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
      return `从以下文本中提取实体和它们之间的关系。

实体类型：Person（人物）、Organization（组织）、Location（地点）、Event（事件）、Product（产品）

关系类型示例：
- WORKS_AT（工作于）
- LIVES_IN（居住在）
- KNOWS（认识）
- ATTENDED（参加）
- OWNS（拥有）
- LIKES（喜欢）
- FOUNDED（创立）
- MANAGES（管理）

文本：${text}

返回 JSON 格式：
{
  "entities": [
    {"type": "Person", "name": "实体名称", "properties": {}}
  ],
  "relationships": [
    {"type": "WORKS_AT", "source": "源实体名称", "target": "目标实体名称", "properties": {}}
  ]
}`;
    } else {
      return `Extract entities and relationships from the following text.

Entity types: Person, Organization, Location, Event, Product

Relationship types examples:
- WORKS_AT
- LIVES_IN
- KNOWS
- ATTENDED
- OWNS
- LIKES
- FOUNDED
- MANAGES

Text: ${text}

Return JSON format:
{
  "entities": [
    {"type": "Person", "name": "entity name", "properties": {}}
  ],
  "relationships": [
    {"type": "WORKS_AT", "source": "source entity name", "target": "target entity name", "properties": {}}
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
   * Parse relationships from LLM response
   */
  private parseRelationships(rawRelationships: any[], entities: Entity[]): Relationship[] {
    return rawRelationships
      .filter(r => r.type && r.source && r.target)
      .map(r => {
        // Try to find entity IDs by name
        const sourceEntity = entities.find(e => e.name === r.source);
        const targetEntity = entities.find(e => e.name === r.target);

        return {
          id: uuidv4(),
          type: r.type,
          source: sourceEntity?.id || r.source,
          target: targetEntity?.id || r.target,
          properties: r.properties || {}
        };
      });
  }

  /**
   * Mock extraction for testing
   */
  private mockExtract(text: string, startTime: number): RelationshipExtractionResult {
    const entities: Entity[] = [];
    const relationships: Relationship[] = [];

    // Simple pattern matching for demo
    let personEntity: Entity | undefined;
    let orgEntity: Entity | undefined;
    let locationEntity: Entity | undefined;

    if (text.includes('Alice') || text.includes('张三')) {
      personEntity = {
        id: uuidv4(),
        type: 'Person',
        name: text.includes('Alice') ? 'Alice' : '张三',
        properties: {}
      };
      entities.push(personEntity);
    }

    if (text.includes('Google') || text.includes('谷歌')) {
      orgEntity = {
        id: uuidv4(),
        type: 'Organization',
        name: text.includes('Google') ? 'Google' : '谷歌',
        properties: {}
      };
      entities.push(orgEntity);
    }

    if (text.includes('旧金山') || text.includes('San Francisco')) {
      locationEntity = {
        id: uuidv4(),
        type: 'Location',
        name: text.includes('旧金山') ? '旧金山' : 'San Francisco',
        properties: {}
      };
      entities.push(locationEntity);
    }

    if (text.includes('北京')) {
      locationEntity = {
        id: uuidv4(),
        type: 'Location',
        name: '北京',
        properties: {}
      };
      entities.push(locationEntity);
    }

    // Extract relationships
    if (personEntity && orgEntity && (text.includes('工作') || text.includes('work'))) {
      relationships.push({
        id: uuidv4(),
        type: 'WORKS_AT',
        source: personEntity.id,
        target: orgEntity.id,
        properties: {}
      });
    }

    if (personEntity && locationEntity && (text.includes('住在') || text.includes('live'))) {
      relationships.push({
        id: uuidv4(),
        type: 'LIVES_IN',
        source: personEntity.id,
        target: locationEntity.id,
        properties: {}
      });
    }

    return {
      entities,
      relationships,
      text,
      processingTime: Date.now() - startTime
    };
  }
}
