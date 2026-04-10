module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: [
    '**/package-manifest.test.ts',
    '**/telegram-memory.test.ts',
    '**/telegram-memory-evaluation.test.ts',
  ],
  collectCoverageFrom: [
    'src/index.ts',
    'src/telegram/**/*.ts',
    '!src/**/*.d.ts',
  ],
  coverageDirectory: 'coverage',
  coverageThreshold: {
    global: {
      branches: 67,
      functions: 82,
      lines: 85,
      statements: 84,
    },
  },
  verbose: true,
};
