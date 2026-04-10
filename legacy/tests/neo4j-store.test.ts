import { Neo4jStore, Entity, Relationship } from '../../src/storage/Neo4jStore';

// Mock neo4j-driver
jest.mock('neo4j-driver', () => {
  const mockRecords: any[] = [];
  const mockSession = {
    run: jest.fn().mockImplementation((query: string, params: any) => {
      return Promise.resolve({
        records: mockRecords,
        summary: {}
      });
    }),
    close: jest.fn().mockResolvedValue(undefined)
  };

  const mockDriver = {
    session: jest.fn().mockReturnValue(mockSession),
    close: jest.fn().mockResolvedValue(undefined)
  };

  return {
    driver: jest.fn().mockReturnValue(mockDriver),
    auth: {
      basic: jest.fn().mockReturnValue({})
    },
    default: {
      driver: jest.fn().mockReturnValue(mockDriver),
      auth: {
        basic: jest.fn().mockReturnValue({})
      }
    }
  };
});

describe('Neo4jStore', () => {
  let store: Neo4jStore;

  beforeEach(() => {
    store = new Neo4jStore({
      uri: 'neo4j://localhost:7687',
      username: 'neo4j',
      password: 'password'
    });
  });

  afterEach(async () => {
    await store.close();
  });

  describe('createNode', () => {
    it('should create a node successfully', async () => {
      const entity: Entity = {
        id: 'user1',
        label: 'Person',
        properties: {
          name: 'Alice',
          age: 30
        }
      };

      // Mock the session run to return a record
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [{ get: () => entity }],
        summary: {}
      });

      const result = await store.createNode(entity);

      expect(result).toEqual(entity);
      expect(session.run).toHaveBeenCalledWith(
        expect.stringContaining('CREATE'),
        expect.objectContaining({
          properties: expect.objectContaining({
            id: 'user1',
            name: 'Alice',
            age: 30
          })
        })
      );
    });

    it('should throw error if node creation fails', async () => {
      const entity: Entity = {
        id: 'user1',
        label: 'Person',
        properties: { name: 'Alice' }
      };

      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [],
        summary: {}
      });

      await expect(store.createNode(entity)).rejects.toThrow('Failed to create node');
    });
  });

  describe('createRelationship', () => {
    it('should create a relationship successfully', async () => {
      const relationship: Relationship = {
        fromId: 'user1',
        toId: 'org1',
        type: 'WORKS_AT',
        properties: { since: 2020 }
      };

      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [{ get: () => relationship }],
        summary: {}
      });

      const result = await store.createRelationship(relationship);

      expect(result).toEqual(relationship);
      expect(session.run).toHaveBeenCalledWith(
        expect.stringContaining('CREATE'),
        expect.objectContaining({
          fromId: 'user1',
          toId: 'org1',
          properties: { since: 2020 }
        })
      );
    });
  });

  describe('findRelated', () => {
    it('should find related entities', async () => {
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      const mockNode = {
        properties: {
          id: 'user2',
          name: 'Bob'
        }
      };

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [
          {
            get: (key: string) => {
              if (key === 'related') return mockNode;
              if (key === 'labels') return ['Person'];
              return null;
            }
          }
        ],
        summary: {}
      });

      const result = await store.findRelated('user1', 'KNOWS', 2);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 'user2',
        label: 'Person',
        properties: mockNode.properties
      });
    });

    it('should return empty array if no related entities found', async () => {
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [],
        summary: {}
      });

      const result = await store.findRelated('user1');

      expect(result).toEqual([]);
    });
  });

  describe('findNode', () => {
    it('should find a node by id', async () => {
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      const mockNode = {
        properties: {
          id: 'user1',
          name: 'Alice'
        }
      };

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [
          {
            get: (key: string) => {
              if (key === 'n') return mockNode;
              if (key === 'labels') return ['Person'];
              return null;
            }
          }
        ],
        summary: {}
      });

      const result = await store.findNode('user1');

      expect(result).toEqual({
        id: 'user1',
        label: 'Person',
        properties: mockNode.properties
      });
    });

    it('should return null if node not found', async () => {
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [],
        summary: {}
      });

      const result = await store.findNode('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('query', () => {
    it('should execute a Cypher query', async () => {
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [
          {
            keys: ['name', 'age'],
            get: (key: string) => {
              if (key === 'name') return 'Alice';
              if (key === 'age') return 30;
              return null;
            }
          }
        ],
        summary: { counters: {} }
      });

      const result = await store.query('MATCH (n:Person) RETURN n.name as name, n.age as age');

      expect(result.records).toHaveLength(1);
      expect(result.records[0]).toEqual({ name: 'Alice', age: 30 });
    });
  });

  describe('deleteNode', () => {
    it('should delete a node', async () => {
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [],
        summary: {}
      });

      await store.deleteNode('user1');

      expect(session.run).toHaveBeenCalledWith(
        expect.stringContaining('DETACH DELETE'),
        { id: 'user1' }
      );
    });
  });

  describe('verifyConnectivity', () => {
    it('should return true if connection is successful', async () => {
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockResolvedValueOnce({
        records: [{ get: () => 1 }],
        summary: {}
      });

      const result = await store.verifyConnectivity();

      expect(result).toBe(true);
    });

    it('should return false if connection fails', async () => {
      const neo4j = require('neo4j-driver');
      const driver = neo4j.driver();
      const session = driver.session();

      (session.run as jest.Mock).mockRejectedValueOnce(new Error('Connection failed'));

      const result = await store.verifyConnectivity();

      expect(result).toBe(false);
    });
  });
});
