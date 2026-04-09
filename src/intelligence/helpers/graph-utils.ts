import { v4 as uuidv4 } from 'uuid';
import { Entity, Relationship } from '../types';
import { IGraphStore } from '../../storage/Neo4jStore';
import type { AddMemoryOptions } from '../manager-types';
import type { Memory } from '../../core/types';
import type { MemoryLogger } from '../logger';
import { formatLoggerError } from '../logger';

export interface GraphSearchResult {
  entities: Entity[];
  relationships: Relationship[];
}

export async function searchGraph(
  graphStore: IGraphStore | undefined,
  entityName: string,
  relationshipType?: string,
  depth: number = 1,
  logger?: MemoryLogger
): Promise<GraphSearchResult> {
  if (!graphStore) {
    return { entities: [], relationships: [] };
  }

  try {
    const query = `
      MATCH (n)
      WHERE n.name CONTAINS $name OR n.id CONTAINS $name
      RETURN n, labels(n) as labels, id(n) as nodeId
      LIMIT 20
    `;
    const result = await graphStore.query(query, { name: entityName });

    if (result.records.length === 0) {
      return { entities: [], relationships: [] };
    }

    const entities: Entity[] = [];
    const entityIds: string[] = [];

    for (const record of result.records) {
      const node: any = record.n;
      const labels: string[] = record.labels || [];
      const nodeId = record.nodeId?.toString() || node.properties?.id || uuidv4();

      entities.push({
        id: nodeId,
        type: (labels[0] || 'Entity') as Entity['type'],
        name: node.properties?.name || nodeId,
        properties: node.properties || {},
      });
      entityIds.push(nodeId);
    }

    const relationships: Relationship[] = [];
    const relPattern = relationshipType ? `:${relationshipType}` : '';

    for (const entityId of entityIds) {
      const relQuery = `
        MATCH (start)-[r${relPattern}*1..${depth}]->(end)
        WHERE start.id = $entityId OR id(start) = $nodeId
        RETURN r, type(r) as relType, start, end
        LIMIT 50
      `;

      try {
        const relResult = await graphStore.query(relQuery, {
          entityId,
          nodeId: entityId,
        });

        for (const record of relResult.records) {
          const rel: any = record.r;
          const relType: string = record.relType;

          if (rel?.start && rel?.end) {
            relationships.push({
              id: uuidv4(),
              type: relType,
              source: String(rel.start),
              target: String(rel.end),
              properties: rel.properties || {},
            });
          }
        }
      } catch {
        const simpleQuery = `
          MATCH (start)-[r${relPattern}]->(end)
          WHERE start.id = $entityId
          RETURN r, type(r) as relType, start, end
          LIMIT 50
        `;
        try {
          const simpleResult = await graphStore.query(simpleQuery, { entityId });
          for (const record of simpleResult.records) {
            const rel: any = record.r;
            relationships.push({
              id: uuidv4(),
              type: record.relType,
              source: entityId,
              target: String(rel?.end || ''),
              properties: rel?.properties || {},
            });
          }
        } catch {
          // ignore
        }
      }
    }

    return { entities, relationships };
  } catch (error) {
    logger?.error?.('Graph search failed.', {
      error: formatLoggerError(error),
      entityName,
    });
    return { entities: [], relationships: [] };
  }
}

export async function storeEntitiesAndRelationships(
  graphStore: IGraphStore | undefined,
  entities: Entity[],
  relationships: Relationship[],
  options: AddMemoryOptions,
  memoryId?: string,
  logger?: MemoryLogger
): Promise<void> {
  if (!graphStore || (entities.length === 0 && relationships.length === 0)) {
    return;
  }

  try {
    for (const entity of entities) {
      try {
        await graphStore.createNode({
          id: entity.id,
          label: capitalizeFirst(entity.type),
          properties: {
            name: entity.name,
            type: entity.type,
            ...entity.properties,
            userId: options.userId || 'default',
            sessionId: options.sessionId,
            memoryId,
          },
        });
      } catch (error) {
        logger?.warn?.('Graph entity create skipped or failed.', {
          entityName: entity.name,
          error: formatLoggerError(error),
        });
      }
    }

    for (const relationship of relationships) {
      try {
        await graphStore.createRelationship({
          fromId: relationship.source,
          toId: relationship.target,
          type: relationship.type,
          properties: {
            ...relationship.properties,
            memoryId,
          },
        });
      } catch (error) {
        logger?.warn?.('Graph relationship create skipped or failed.', {
          relationshipType: relationship.type,
          error: formatLoggerError(error),
        });
      }
    }
  } catch (error) {
    logger?.error?.('Failed to store entities and relationships.', {
      error: formatLoggerError(error),
      entityCount: entities.length,
      relationshipCount: relationships.length,
    });
  }
}

export function partialMatch(entityName: string, content: string): boolean {
  const lower = content.toLowerCase();
  const name = entityName.toLowerCase();
  const words = lower.split(/\s+/);
  return words.some((word) => word.includes(name) || name.includes(word));
}

function capitalizeFirst(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
