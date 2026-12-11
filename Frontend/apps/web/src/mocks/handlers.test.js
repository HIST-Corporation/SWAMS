import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The app serves its mocks from `mocks/handlers.js`, which spreads each
 * feature's handler array. A feature handler that is not spread there is never
 * registered, so the page that calls it sees an unhandled request. This test
 * reads every `features/<name>/mocks/handlers.js` export and checks it is wired.
 */
const SRC = fileURLToPath(new URL('..', import.meta.url));
const AGGREGATOR = join(SRC, 'mocks', 'handlers.js');

function featureHandlerFiles() {
  return readdirSync(join(SRC, 'features'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(SRC, 'features', entry.name, 'mocks', 'handlers.js'))
    .filter((file) => existsSync(file));
}

function exportedHandlers(file) {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/export const (\w+Handlers)\s*=/g)].map((match) => match[1]);
}

describe('app mock handlers', () => {
  it('registers every feature handler export', () => {
    const files = featureHandlerFiles();
    expect(files.length, 'finds the feature handler files').toBeGreaterThan(10);

    const wired = new Set(
      [...readFileSync(AGGREGATOR, 'utf8').matchAll(/\.\.\.(\w+)/g)].map((match) => match[1]),
    );

    const missing = [];
    for (const file of files) {
      for (const name of exportedHandlers(file)) {
        if (!wired.has(name)) {
          missing.push(`${relative(SRC, file).replaceAll('\\', '/')}: ${name}`);
        }
      }
    }
    expect(missing, 'every feature handler must be spread into mocks/handlers.js').toEqual([]);
  });
});
