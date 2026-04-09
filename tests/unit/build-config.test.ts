const buildConfig = require('../../tsconfig.build.json');

describe('build config', () => {
  it('should compile only product-facing entrypoints', () => {
    expect(buildConfig.files).toEqual([
      'src/index.ts',
      'src/advanced.ts',
    ]);
  });

  it('should keep build output free from jest-only type requirements', () => {
    expect(buildConfig.compilerOptions.types).toEqual(['node']);
  });
});
