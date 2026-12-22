/** @type {import('jest').Config} */
module.exports = {
  rootDir: '.',
  testEnvironment: 'node',
  testRegex: '(src|test)/.*\\.spec\\.ts$',
  // *.process.spec.ts build and run the server as a child process (slow): `npm run test:process`.
  testPathIgnorePatterns: ['/node_modules/', '\\.process\\.spec\\.ts$'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  // Prisma 7 generated client uses ESM-style '.js' specifiers in TS sources.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  setupFiles: ['<rootDir>/test/test-env.ts'],
  globalSetup: '<rootDir>/test/global-setup.ts',
  collectCoverageFrom: ['src/**/*.ts', '!src/generated/**', '!src/main.ts', '!src/**/*.module.ts'],
  coverageDirectory: 'coverage',
};
