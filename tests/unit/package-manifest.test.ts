import packageJson from '../../package.json';

describe('package manifest', () => {
  it('should expose only the intended public entrypoints', () => {
    expect(packageJson.main).toBe('dist/index.js');
    expect(packageJson.types).toBe('dist/index.d.ts');
    expect(packageJson.exports).toEqual({
      '.': {
        types: './dist/index.d.ts',
        require: './dist/index.js',
        default: './dist/index.js',
      },
      './package.json': './package.json',
    });
  });

  it('should whitelist only release files needed for npm consumers', () => {
    expect(packageJson.files).toEqual(['dist', 'README.md', 'CHANGELOG.md']);
  });

  it('should rebuild before packing to avoid stale dist artifacts', () => {
    expect(packageJson.scripts.clean).toContain("rmSync('dist'");
    expect(packageJson.scripts.build).toBe('npm run clean && tsc -p tsconfig.build.json');
    expect(packageJson.scripts.typecheck).toBe('tsc -p tsconfig.build.json --noEmit');
    expect(packageJson.scripts.format).toBe('prettier --write .');
    expect(packageJson.scripts['format:check']).toBe('prettier --check .');
    expect(packageJson.scripts.lint).toBe('eslint . --ext .ts');
    expect(packageJson.scripts.prepack).toBe('npm run build');
    expect(packageJson.scripts['pack:check']).toBe('npm pack --dry-run --cache .npm-cache');
    expect(packageJson.scripts['release:check']).toBe('npm run verify && npm run pack:check');
    expect(packageJson.scripts.verify).toBe(
      'npm run format:check && npm run lint && npm run build && npm run typecheck && npm run test',
    );
  });

  it('should declare the supported node runtime', () => {
    expect(packageJson.engines).toEqual({
      node: '>=18',
    });
  });

  it('should keep the dependency surface aligned with the file-first Telegram product', () => {
    expect(packageJson.dependencies).toEqual({
      openai: '^4.28.4',
    });
    expect(packageJson.devDependencies).not.toHaveProperty('@qdrant/js-client-rest');
    expect(packageJson.devDependencies).not.toHaveProperty('better-sqlite3');
    expect(packageJson.devDependencies).not.toHaveProperty('neo4j-driver');
    expect(packageJson.devDependencies).not.toHaveProperty('grammy');
  });
});
