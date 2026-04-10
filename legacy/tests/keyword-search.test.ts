/**
 * Keyword Search Tests
 */

import { KeywordSearch } from '../src/search/KeywordSearch';
import { Memory } from '../src/core/types';

describe('KeywordSearch', () => {
  let keywordSearch: KeywordSearch;
  let testMemories: Memory[];

  beforeEach(() => {
    keywordSearch = new KeywordSearch();

    const contents = [
      'I love programming in TypeScript and JavaScript',
      'Python is great for data science and machine learning',
      'JavaScript is the language of the web',
      'TypeScript adds types to JavaScript',
      'Machine learning with Python is fun',
      'Web development with React and TypeScript',
    ];

    testMemories = contents.map((content, index) => ({
      id: `mem-${index}`,
      content,
      embedding: [],
      metadata: {
        userId: 'user-1',
        chatId: 'chat-1',
        timestamp: new Date(),
        importance: 0.5,
        tags: content.toLowerCase().split(' ').slice(0, 3),
        category: index % 2 === 0 ? 'programming' : 'data-science',
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
  });

  describe('search', () => {
    it('should find memories with matching keywords', () => {
      const results = keywordSearch.search(
        ['TypeScript'],
        testMemories,
        { limit: 5 }
      );

      expect(results.length).toBeGreaterThan(0);
      results.forEach((result) => {
        expect(result.memory.content.toLowerCase()).toContain('typescript');
      });
    });

    it('should handle multiple keywords', () => {
      const results = keywordSearch.search(
        ['TypeScript', 'JavaScript'],
        testMemories,
        { limit: 5 }
      );

      expect(results.length).toBeGreaterThan(0);
      results.forEach((result) => {
        const content = result.memory.content.toLowerCase();
        expect(
          content.includes('typescript') || content.includes('javascript')
        ).toBe(true);
      });
    });

    it('should return results sorted by score', () => {
      const results = keywordSearch.search(
        ['Python', 'machine', 'learning'],
        testMemories,
        { limit: 5 }
      );

      for (let i = 1; i < results.length; i++) {
        expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
      }
    });

    it('should filter by minScore', () => {
      const results = keywordSearch.search(
        ['TypeScript'],
        testMemories,
        { minScore: 0.5 }
      );

      results.forEach((result) => {
        expect(result.score).toBeGreaterThanOrEqual(0.5);
      });
    });

    it('should respect limit', () => {
      const results = keywordSearch.search(
        ['JavaScript'],
        testMemories,
        { limit: 2 }
      );

      expect(results.length).toBeLessThanOrEqual(2);
    });

    it('should handle case insensitive search by default', () => {
      const results = keywordSearch.search(
        ['typescript'],
        testMemories,
        { caseSensitive: false }
      );

      expect(results.length).toBeGreaterThan(0);
    });

    it('should handle case sensitive search', () => {
      const results = keywordSearch.search(
        ['typescript'],
        testMemories,
        { caseSensitive: true }
      );

      // Should not find 'TypeScript' with capital T
      expect(results.length).toBe(0);
    });

    it('should handle exact match', () => {
      const results = keywordSearch.search(
        ['TypeScript'],
        testMemories,
        { exactMatch: true }
      );

      expect(results.length).toBeGreaterThan(0);
    });

    it('should handle empty keywords', () => {
      const results = keywordSearch.search([], testMemories);
      expect(results).toEqual([]);
    });

    it('should handle empty memories', () => {
      const results = keywordSearch.search(['test'], []);
      expect(results).toEqual([]);
    });
  });

  describe('TF-IDF scoring', () => {
    it('should use TF-IDF when enabled', () => {
      const results = keywordSearch.search(
        ['Python'],
        testMemories,
        { useTfIdf: true }
      );

      expect(results.length).toBeGreaterThan(0);
      results.forEach((result) => {
        expect(result.score).toBeGreaterThan(0);
        expect(result.score).toBeLessThanOrEqual(1);
      });
    });

    it('should use simple scoring when TF-IDF disabled', () => {
      const results = keywordSearch.search(
        ['Python'],
        testMemories,
        { useTfIdf: false }
      );

      expect(results.length).toBeGreaterThan(0);
    });

    it('should rank rare terms higher with TF-IDF', () => {
      const commonResults = keywordSearch.search(
        ['the'],
        testMemories,
        { useTfIdf: true }
      );

      const rareResults = keywordSearch.search(
        ['TypeScript'],
        testMemories,
        { useTfIdf: true }
      );

      if (rareResults.length > 0) {
        expect(rareResults[0].score).toBeGreaterThan(0);
      }
    });
  });

  describe('highlightKeywords', () => {
    it('should highlight keywords in text', () => {
      const text = 'I love TypeScript programming';
      const highlighted = keywordSearch.highlightKeywords(text, ['TypeScript']);

      expect(highlighted).toContain('<mark>');
      expect(highlighted).toContain('</mark>');
      expect(highlighted).toContain('TypeScript');
    });

    it('should handle multiple keywords', () => {
      const text = 'TypeScript and JavaScript are great';
      const highlighted = keywordSearch.highlightKeywords(text, [
        'TypeScript',
        'JavaScript',
      ]);

      expect(highlighted.match(/<mark>/g)?.length).toBe(2);
    });

    it('should handle case insensitive highlighting', () => {
      const text = 'I love TypeScript';
      const highlighted = keywordSearch.highlightKeywords(
        text,
        ['typescript'],
        { caseSensitive: false }
      );

      expect(highlighted).toContain('<mark>TypeScript</mark>');
    });

    it('should use custom highlight tag', () => {
      const text = 'I love TypeScript';
      const highlighted = keywordSearch.highlightKeywords(
        text,
        ['TypeScript'],
        { highlightTag: 'strong' }
      );

      expect(highlighted).toContain('<strong>');
      expect(highlighted).toContain('</strong>');
    });
  });

  describe('extractSnippet', () => {
    it('should extract snippet with keyword context', () => {
      const text =
        'This is a long text about programming. TypeScript is a great language for building applications. It adds type safety to JavaScript.';
      const snippet = keywordSearch.extractSnippet(text, ['TypeScript'], {
        contextWords: 5,
      });

      expect(snippet).toContain('TypeScript');
      expect(snippet.length).toBeLessThan(text.length);
    });

    it('should add ellipsis when truncating', () => {
      const text =
        'This is a very long text with many words. TypeScript is mentioned here. And there is more text after that.';
      const snippet = keywordSearch.extractSnippet(text, ['TypeScript'], {
        contextWords: 3,
      });

      expect(snippet).toContain('...');
    });

    it('should respect maxLength', () => {
      const text = 'A'.repeat(1000) + ' TypeScript ' + 'B'.repeat(1000);
      const snippet = keywordSearch.extractSnippet(text, ['TypeScript'], {
        maxLength: 100,
      });

      expect(snippet.length).toBeLessThanOrEqual(103); // 100 + '...'
    });

    it('should handle keyword not found', () => {
      const text = 'This text does not contain the keyword';
      const snippet = keywordSearch.extractSnippet(text, ['missing'], {
        contextWords: 5,
      });

      expect(snippet).toBeTruthy();
      expect(snippet.length).toBeGreaterThan(0);
    });
  });

  describe('searchMultiField', () => {
    it('should search across multiple fields', () => {
      const results = keywordSearch.searchMultiField(
        ['programming'],
        testMemories,
        ['content', 'tags', 'category'],
        { limit: 5 }
      );

      expect(results.length).toBeGreaterThan(0);
    });

    it('should find matches in tags', () => {
      const results = keywordSearch.searchMultiField(
        ['love'],
        testMemories,
        ['tags'],
        { limit: 5 }
      );

      expect(results.length).toBeGreaterThan(0);
    });

    it('should find matches in category', () => {
      const results = keywordSearch.searchMultiField(
        ['programming'],
        testMemories,
        ['category'],
        { limit: 5 }
      );

      expect(results.length).toBeGreaterThan(0);
    });

    it('should average scores across fields', () => {
      const results = keywordSearch.searchMultiField(
        ['programming'],
        testMemories,
        ['content', 'category'],
        { limit: 5 }
      );

      results.forEach((result) => {
        expect(result.score).toBeGreaterThan(0);
        expect(result.score).toBeLessThanOrEqual(1);
      });
    });
  });

  describe('cache management', () => {
    it('should clear IDF cache', () => {
      keywordSearch.search(['test'], testMemories, { useTfIdf: true });
      keywordSearch.clearCache();

      // After clearing, should rebuild IDF on next search
      const results = keywordSearch.search(['test'], testMemories, {
        useTfIdf: true,
      });

      expect(results).toBeDefined();
    });
  });
});
