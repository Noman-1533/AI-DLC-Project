const base = require('./jest.config');

/**
 * Process-level tests (bolt 010, NFR-3): they build the server and run it as a child process, so
 * they take a minute or more and are not part of `npm run check`. Run with `npm run test:process`.
 */
/** @type {import('jest').Config} */
module.exports = {
  ...base,
  testRegex: 'test/.*\\.process\\.spec\\.ts$',
  testPathIgnorePatterns: ['/node_modules/'],
};
