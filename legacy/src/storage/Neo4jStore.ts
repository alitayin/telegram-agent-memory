import neo4j, { Driver, Session, Result } from 'neo4j-driver';

export interface Neo4jConfig {
  uri: string;
  username: string;
  password: string;
  database?: string;
}

export interface Entity {
  id: string;
  label: string;
  properties: Record<string, any>;
}

export interface Relationship {
  fromId: string;
  toId: string;
  type: string;
  properties?: Record<string, any>;
}

export interface RelatedResult {
  id: string;
  label: string;
  properties: Record<string, any>;
}

export interface QueryResult {
  records: any[];
  summary: any;
}

/**
 * 图存储接口
 * 定义节点和关系存储的基本操作
 */
export interface IGraphStore {
  createNode(entity: Entity): Promise<Entity>;
  createRelationship(relationship: Relationship): Promise<Relationship>;
  findRelated(entityName: string, relationshipType?: string, depth?: number): Promise<RelatedResult[]>;
  query(cypherQuery: string, params?: Record<string, any>): Promise<QueryResult>;
  deleteNode(entityName: string): Promise<void>;
}

/**
 * Neo4j 图数据库存储
 * 提供节点和关系的创建、查询功能
 */
export class Neo4jStore implements IGraphStore {
  private driver: Driver;
  private database: string;

  constructor(config: Neo4jConfig) {
    this.driver = neo4j.driver(
      config.uri,
      neo4j.auth.basic(config.username, config.password)
    );
    this.database = config.database || 'neo4j';
  }

  /**
   * 获取会话
   */
  private getSession(): Session {
    return this.driver.session({ database: this.database });
  }

  /**
   * 创建节点
   */
  async createNode(entity: Entity): Promise<Entity> {
    const session = this.getSession();
    try {
      const query = `
        CREATE (n:${entity.label} $properties)
        RETURN n
      `;

      const result = await session.run(query, {
        properties: { ...entity.properties, id: entity.id }
      });

      if (result.records.length === 0) {
        throw new Error('Failed to create node');
      }

      return entity;
    } finally {
      await session.close();
    }
  }

  /**
   * 创建关系
   */
  async createRelationship(relationship: Relationship): Promise<Relationship> {
    const session = this.getSession();
    try {
      const query = `
        MATCH (from {id: $fromId})
        MATCH (to {id: $toId})
        CREATE (from)-[r:${relationship.type} $properties]->(to)
        RETURN r
      `;

      const result = await session.run(query, {
        fromId: relationship.fromId,
        toId: relationship.toId,
        properties: relationship.properties || {}
      });

      if (result.records.length === 0) {
        throw new Error('Failed to create relationship');
      }

      return relationship;
    } finally {
      await session.close();
    }
  }

  /**
   * 查找相关实体
   */
  async findRelated(
    entityId: string,
    relationshipType?: string,
    depth: number = 1
  ): Promise<RelatedResult[]> {
    const session = this.getSession();
    try {
      const relPattern = relationshipType ? `:${relationshipType}` : '';
      const query = `
        MATCH (start {id: $entityId})-[${relPattern}*1..${depth}]->(related)
        RETURN DISTINCT related, labels(related) as labels
      `;

      const result = await session.run(query, { entityId });

      return result.records.map(record => {
        const node = record.get('related');
        const labels = record.get('labels');
        return {
          id: node.properties.id,
          label: labels[0] || 'Node',
          properties: node.properties
        } as RelatedResult;
      });
    } finally {
      await session.close();
    }
  }

  /**
   * 查找节点
   */
  async findNode(id: string): Promise<Entity | null> {
    const session = this.getSession();
    try {
      const query = `
        MATCH (n {id: $id})
        RETURN n, labels(n) as labels
      `;

      const result = await session.run(query, { id });

      if (result.records.length === 0) {
        return null;
      }

      const record = result.records[0];
      const node = record.get('n');
      const labels = record.get('labels');

      return {
        id: node.properties.id,
        label: labels[0] || 'Node',
        properties: node.properties
      };
    } finally {
      await session.close();
    }
  }

  /**
   * 执行 Cypher 查询
   */
  async query(cypherQuery: string, parameters: Record<string, any> = {}): Promise<QueryResult> {
    const session = this.getSession();
    try {
      const result = await session.run(cypherQuery, parameters);

      return {
        records: result.records.map(record => {
          const obj: Record<string, any> = {};
          record.keys.forEach((key: PropertyKey) => {
            obj[String(key)] = record.get(key);
          });
          return obj;
        }),
        summary: result.summary
      };
    } finally {
      await session.close();
    }
  }

  /**
   * 删除节点
   */
  async deleteNode(id: string): Promise<void> {
    const session = this.getSession();
    try {
      const query = `
        MATCH (n {id: $id})
        DETACH DELETE n
      `;
      await session.run(query, { id });
    } finally {
      await session.close();
    }
  }

  /**
   * 删除关系
   */
  async deleteRelationship(fromId: string, toId: string, type?: string): Promise<void> {
    const session = this.getSession();
    try {
      const relPattern = type ? `:${type}` : '';
      const query = `
        MATCH (from {id: $fromId})-[r${relPattern}]->(to {id: $toId})
        DELETE r
      `;
      await session.run(query, { fromId, toId });
    } finally {
      await session.close();
    }
  }

  /**
   * 清空数据库
   */
  async clear(): Promise<void> {
    const session = this.getSession();
    try {
      await session.run('MATCH (n) DETACH DELETE n');
    } finally {
      await session.close();
    }
  }

  /**
   * 验证连接
   */
  async verifyConnectivity(): Promise<boolean> {
    const session = this.getSession();
    try {
      await session.run('RETURN 1');
      return true;
    } catch (error) {
      return false;
    } finally {
      await session.close();
    }
  }

  /**
   * 关闭连接
   */
  async close(): Promise<void> {
    await this.driver.close();
  }
}
