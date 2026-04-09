import { Neo4jStore, Entity, Relationship } from '../storage/Neo4jStore';

export interface GraphEntity {
  id: string;
  type: 'person' | 'organization' | 'location' | 'concept' | 'event';
  name: string;
  properties?: Record<string, any>;
}

export interface GraphRelationship {
  from: string;
  to: string;
  type: string;
  properties?: Record<string, any>;
}

export interface GraphQuery {
  entityId: string;
  relationshipTypes?: string[];
  depth?: number;
}

export interface GraphPath {
  entities: GraphEntity[];
  relationships: GraphRelationship[];
}

/**
 * 图记忆管理器
 * 管理实体和关系的存储与查询
 */
export class GraphMemoryManager {
  private store: Neo4jStore;

  constructor(store: Neo4jStore) {
    this.store = store;
  }

  /**
   * 存储实体
   */
  async storeEntity(entity: GraphEntity): Promise<void> {
    const neo4jEntity: Entity = {
      id: entity.id,
      label: this.capitalizeType(entity.type),
      properties: {
        name: entity.name,
        type: entity.type,
        ...entity.properties
      }
    };

    await this.store.createNode(neo4jEntity);
  }

  /**
   * 存储关系
   */
  async storeRelationship(relationship: GraphRelationship): Promise<void> {
    const neo4jRelationship: Relationship = {
      fromId: relationship.from,
      toId: relationship.to,
      type: this.normalizeRelationType(relationship.type),
      properties: relationship.properties
    };

    await this.store.createRelationship(neo4jRelationship);
  }

  /**
   * 查询相关实体
   */
  async findRelatedEntities(
    entityId: string,
    relationshipType?: string,
    depth: number = 1
  ): Promise<GraphEntity[]> {
    const normalizedType = relationshipType
      ? this.normalizeRelationType(relationshipType)
      : undefined;

    const entities = await this.store.findRelated(entityId, normalizedType, depth);

    return entities.map(entity => ({
      id: entity.id,
      type: (entity.properties.type || entity.label.toLowerCase()) as GraphEntity['type'],
      name: entity.properties.name,
      properties: entity.properties
    }));
  }

  /**
   * 多跳查询
   */
  async multiHopQuery(query: GraphQuery): Promise<GraphEntity[]> {
    const { entityId, relationshipTypes, depth = 2 } = query;

    if (relationshipTypes && relationshipTypes.length > 0) {
      // 查询特定类型的关系
      const allEntities: GraphEntity[] = [];
      for (const relType of relationshipTypes) {
        const entities = await this.findRelatedEntities(entityId, relType, depth);
        allEntities.push(...entities);
      }

      // 去重
      const uniqueEntities = new Map<string, GraphEntity>();
      allEntities.forEach(entity => {
        uniqueEntities.set(entity.id, entity);
      });

      return Array.from(uniqueEntities.values());
    } else {
      // 查询所有类型的关系
      return this.findRelatedEntities(entityId, undefined, depth);
    }
  }

  /**
   * 查找路径
   */
  async findPath(fromId: string, toId: string, maxDepth: number = 3): Promise<GraphPath | null> {
    const query = `
      MATCH path = shortestPath((from {id: $fromId})-[*1..${maxDepth}]-(to {id: $toId}))
      RETURN path
    `;

    const result = await this.store.query(query, { fromId, toId });

    if (result.records.length === 0) {
      return null;
    }

    const path = result.records[0].path;
    const entities: GraphEntity[] = [];
    const relationships: GraphRelationship[] = [];

    // 解析路径中的节点
    for (const node of path.segments.flatMap((s: any) => [s.start, s.end])) {
      if (!entities.find(e => e.id === node.properties.id)) {
        entities.push({
          id: node.properties.id,
          type: node.properties.type || node.labels[0].toLowerCase(),
          name: node.properties.name,
          properties: node.properties
        });
      }
    }

    // 解析路径中的关系
    for (const segment of path.segments) {
      relationships.push({
        from: segment.start.properties.id,
        to: segment.end.properties.id,
        type: segment.relationship.type,
        properties: segment.relationship.properties
      });
    }

    return { entities, relationships };
  }

  /**
   * 查询实体的邻居
   */
  async getNeighbors(entityId: string): Promise<{
    incoming: GraphEntity[];
    outgoing: GraphEntity[];
  }> {
    // 查询入边
    const incomingQuery = `
      MATCH (source)-[]->(target {id: $entityId})
      RETURN DISTINCT source, labels(source) as labels
    `;
    const incomingResult = await this.store.query(incomingQuery, { entityId });

    const incoming = incomingResult.records.map(record => ({
      id: record.source.properties.id,
      type: record.source.properties.type || record.labels[0].toLowerCase(),
      name: record.source.properties.name,
      properties: record.source.properties
    }));

    // 查询出边
    const outgoingQuery = `
      MATCH (source {id: $entityId})-[]->(target)
      RETURN DISTINCT target, labels(target) as labels
    `;
    const outgoingResult = await this.store.query(outgoingQuery, { entityId });

    const outgoing = outgoingResult.records.map(record => ({
      id: record.target.properties.id,
      type: record.target.properties.type || record.labels[0].toLowerCase(),
      name: record.target.properties.name,
      properties: record.target.properties
    }));

    return { incoming, outgoing };
  }

  /**
   * 获取实体
   */
  async getEntity(id: string): Promise<GraphEntity | null> {
    const entity = await this.store.findNode(id);

    if (!entity) {
      return null;
    }

    return {
      id: entity.id,
      type: (entity.properties.type || entity.label.toLowerCase()) as GraphEntity['type'],
      name: entity.properties.name,
      properties: entity.properties
    };
  }

  /**
   * 删除实体
   */
  async deleteEntity(id: string): Promise<void> {
    await this.store.deleteNode(id);
  }

  /**
   * 删除关系
   */
  async deleteRelationship(from: string, to: string, type?: string): Promise<void> {
    const normalizedType = type ? this.normalizeRelationType(type) : undefined;
    await this.store.deleteRelationship(from, to, normalizedType);
  }

  /**
   * 统计信息
   */
  async getStats(): Promise<{
    nodeCount: number;
    relationshipCount: number;
    nodesByType: Record<string, number>;
  }> {
    // 节点总数
    const nodeCountResult = await this.store.query('MATCH (n) RETURN count(n) as count');
    const nodeCount = nodeCountResult.records[0].count.toNumber();

    // 关系总数
    const relCountResult = await this.store.query('MATCH ()-[r]->() RETURN count(r) as count');
    const relationshipCount = relCountResult.records[0].count.toNumber();

    // 按类型统计节点
    const nodesByTypeResult = await this.store.query(`
      MATCH (n)
      RETURN n.type as type, count(n) as count
    `);

    const nodesByType: Record<string, number> = {};
    nodesByTypeResult.records.forEach(record => {
      const type = record.type || 'unknown';
      nodesByType[type] = record.count.toNumber();
    });

    return { nodeCount, relationshipCount, nodesByType };
  }

  /**
   * 规范化关系类型（转为大写，替换空格为下划线）
   */
  private normalizeRelationType(type: string): string {
    return type.toUpperCase().replace(/\s+/g, '_');
  }

  /**
   * 首字母大写
   */
  private capitalizeType(type: string): string {
    return type.charAt(0).toUpperCase() + type.slice(1);
  }
}
