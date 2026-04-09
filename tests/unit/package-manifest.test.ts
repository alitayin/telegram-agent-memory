const packageJson = require('../../package.json');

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
      './advanced': {
        types: './dist/advanced.d.ts',
        require: './dist/advanced.js',
        default: './dist/advanced.js',
      },
      './package.json': './package.json',
    });
  });

  it('should whitelist only release files needed for npm consumers', () => {
    expect(packageJson.files).toEqual(['dist', 'README.md']);
  });

  it('should rebuild before packing to avoid stale dist artifacts', () => {
    expect(packageJson.scripts.clean).toContain("rmSync('dist'");
    expect(packageJson.scripts.build).toBe('npm run clean && tsc -p tsconfig.build.json');
    expect(packageJson.scripts.prepack).toBe('npm run build');
  });

  it('should declare the supported node runtime', () => {
    expect(packageJson.engines).toEqual({
      node: '>=18',
    });
  });
});
