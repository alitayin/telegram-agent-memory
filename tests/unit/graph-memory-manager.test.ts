import { GraphMemoryManager, GraphEntity, GraphRelationship } from '../../src/intelligence/GraphMemoryManager';
import { Neo4jStore } from '../../src/storage/Neo4jStore';

// Mock Neo4jStore
jest.mock('../../src/storage/Neo4jStore');

describe('GraphMemoryManager', () => {
  let manager: GraphMemoryManager;
  let mockStore: jest.Mocked<Neo4jStore>;

  beforeEach(() => {
    mockStore = new Neo4jStore({
      uri: 'neo4j://localhost:7687',
      username: 'neo4j',
      password: 'password'
    }) as jest.Mocked<Neo4jStore>;

    manager = new GraphMemoryManager(mockStore);
  });

  describe('storeEntity', () => {
    it('should store an entity', async () => {
      const entity: GraphEntity = {
        id: 'person1',
        type: 'person',
        name: 'Alice',
        properties: { age: 30 }
      };

      mockStore.createNode = jest.fn().mockResolvedValue(undefined);

      await manager.storeEntity(entity);

      expect(mockStore.createNode).toHaveBeenCalledWith({
        id: 'person1',
        label: 'Person',
        properties: {
          name: 'Alice',
          type: 'person',
          age: 30
        }
      });
    });
  });

  describe('storeRelationship', () => {
    it('should store a relationship', async () => {
      const relationship: GraphRelationship = {
        from: 'person1',
        to: 'org1',
        type: 'works at',
        properties: { since: 2020 }
      };

      mockStore.createRelationship = jest.fn().mockResolvedValue(undefined);

      await manager.storeRelationship(relationship);

      expect(mockStore.createRelationship).toHaveBeenCalledWith({
        fromId: 'person1',
        toId: 'org1',
        type: 'WORKS_AT',
        properties: { since: 2020 }
      });
    });
  });

  describe('findRelatedEntities', () => {
    it('should find related entities', async () => {
      mockStore.findRelated = jest.fn().mockResolvedValue([
        {
          id: 'person2',
          label: 'Person',
          properties: {
            name: 'Bob',
            type: 'person'
          }
        }
      ]);

      const result = await manager.findRelatedEntities('person1', 'knows', 1);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'person2',
        type: 'person',
        name: 'Bob',
        properties: {
          name: 'Bob',
          type: 'person'
        }
      });

      expect(mockStore.findRelated).toHaveBeenCalledWith('person1', 'KNOWS', 1);
    });

    it('should find related entities without relationship type', async () => {
      mockStore.findRelated = jest.fn().mockResolvedValue([]);

      await manager.findRelatedEntities('person1');

      expect(mockStore.findRelated).toHaveBeenCalledWith('person1', undefined, 1);
    });
  });

  describe('multiHopQuery', () => {
    it('should perform multi-hop query with specific relationship types', async () => {
      mockStore.findRelated = jest.fn()
        .mockResolvedValueOnce([
          {
            id: 'person2',
            label: 'Person',
            properties: { name: 'Bob', type: 'person' }
          }
        ])
        .mockResolvedValueOnce([
          {
            id: 'org1',
            label: 'Organization',
            properties: { name: 'Google', type: 'organization' }
          }
        ]);

      const result = await manager.multiHopQuery({
        entityId: 'person1',
        relationshipTypes: ['knows', 'works at'],
        depth: 2
      });

      expect(result).toHaveLength(2);
      expect(mockStore.findRelated).toHaveBeenCalledTimes(2);
    });

    it('should deduplicate entities in multi-hop query', async () => {
      mockStore.findRelated = jest.fn()
        .mockResolvedValueOnce([
          {
            id: 'person2',
            label: 'Person',
            properties: { name: 'Bob', type: 'person' }
          }
        ])
        .mockResolvedValueOnce([
          {
            id: 'person2',
            label: 'Person',
            properties: { name: 'Bob', type: 'person' }
          }
        ]);

      const result = await manager.multiHopQuery({
        entityId: 'person1',
        relationshipTypes: ['knows', 'friend of'],
        depth: 2
      });

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('person2');
    });

    it('should query all relationship types if not specified', async () => {
      mockStore.findRelated = jest.fn().mockResolvedValue([]);

      await manager.multiHopQuery({
        entityId: 'person1',
        depth: 3
      });

      expect(mockStore.findRelated).toHaveBeenCalledWith('person1', undefined, 3);
    });
  });

  describe('findPath', () => {
    it('should find shortest path between two entities', async () => {
      mockStore.query = jest.fn().mockResolvedValue({
        records: [
          {
            path: {
              segments: [
                {
                  start: {
                    properties: { id: 'person1', name: 'Alice', type: 'person' },
                    labels: ['Person']
                  },
                  end: {
                    properties: { id: 'person2', name: 'Bob', type: 'person' },
                    labels: ['Person']
                  },
                  relationship: {
                    type: 'KNOWS',
                    properties: {}
                  }
                }
              ]
            }
          }
        ],
        summary: {}
      });

      const result = await manager.findPath('person1', 'person2', 3);

      expect(result).not.toBeNull();
      expect(result?.entities).toHaveLength(2);
      expect(result?.relationships).toHaveLength(1);
    });

    it('should return null if no path found', async () => {
      mockStore.query = jest.fn().mockResolvedValue({
        records: [],
        summary: {}
      });

      const result = await manager.findPath('person1', 'person2');

      expect(result).toBeNull();
    });
  });

  describe('getNeighbors', () => {
    it('should get incoming and outgoing neighbors', async () => {
      mockStore.query = jest.fn()
        .mockResolvedValueOnce({
          records: [
            {
              source: {
                properties: { id: 'person2', name: 'Bob', type: 'person' }
              },
              labels: ['Person']
            }
          ],
          summary: {}
        })
        .mockResolvedValueOnce({
          records: [
            {
              target: {
                properties: { id: 'org1', name: 'Google', type: 'organization' }
              },
              labels: ['Organization']
            }
          ],
          summary: {}
        });

      const result = await manager.getNeighbors('person1');

      expect(result.incoming).toHaveLength(1);
      expect(result.incoming[0].id).toBe('person2');
      expect(result.outgoing).toHaveLength(1);
      expect(result.outgoing[0].id).toBe('org1');
    });
  });

  describe('getEntity', () => {
    it('should get an entity by id', async () => {
      mockStore.findNode = jest.fn().mockResolvedValue({
        id: 'person1',
        label: 'Person',
        properties: {
          name: 'Alice',
          type: 'person',
          age: 30
        }
      });

      const result = await manager.getEntity('person1');

      expect(result).toEqual({
        id: 'person1',
        type: 'person',
        name: 'Alice',
        properties: {
          name: 'Alice',
          type: 'person',
          age: 30
        }
      });
    });

    it('should return null if entity not found', async () => {
      mockStore.findNode = jest.fn().mockResolvedValue(null);

      const result = await manager.getEntity('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('deleteEntity', () => {
    it('should delete an entity', async () => {
      mockStore.deleteNode = jest.fn().mockResolvedValue(undefined);

      await manager.deleteEntity('person1');

      expect(mockStore.deleteNode).toHaveBeenCalledWith('person1');
    });
  });

  describe('deleteRelationship', () => {
    it('should delete a relationship', async () => {
      mockStore.deleteRelationship = jest.fn().mockResolvedValue(undefined);

      await manager.deleteRelationship('person1', 'org1', 'works at');

      expect(mockStore.deleteRelationship).toHaveBeenCalledWith('person1', 'org1', 'WORKS_AT');
    });
  });

  describe('getStats', () => {
    it('should return graph statistics', async () => {
      mockStore.query = jest.fn()
        .mockResolvedValueOnce({
          records: [{ count: { toNumber: () => 100 } }],
          summary: {}
        })
        .mockResolvedValueOnce({
          records: [{ count: { toNumber: () => 50 } }],
          summary: {}
        })
        .mockResolvedValueOnce({
          records: [
            { type: 'person', count: { toNumber: () => 60 } },
            { type: 'organization', count: { toNumber: () => 40 } }
          ],
          summary: {}
        });

      const result = await manager.getStats();

      expect(result).toEqual({
        nodeCount: 100,
        relationshipCount: 50,
        nodesByType: {
          person: 60,
          organization: 40
        }
      });
    });
  });
});
