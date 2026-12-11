import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * MSW 3 renamed the unhandled-request option to `onUnhandledFrame`. It ignores
 * the old name without an error, so a stale call would pass every test and
 * still let unhandled requests through. This test reads every call to
 * `server.listen(...)` and `worker.start(...)` in `src` and fails on any option
 * this version does not support.
 */
const SRC = fileURLToPath(new URL('..', import.meta.url));
const SUPPORTED = new Set(['onUnhandledFrame']);
const OPTION = /(?:server\.listen|worker\.start)\(\{\s*([\w$]+)/g;

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(js|jsx)$/.test(entry.name) ? [path] : [];
  });
}

describe('MSW option names', () => {
  it('passes only option names this MSW version reads', () => {
    const unknown = [];
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(OPTION)) {
        if (!SUPPORTED.has(match[1])) {
          unknown.push(`${relative(SRC, file).replaceAll('\\', '/')}: ${match[1]}`);
        }
      }
    }
    expect(unknown, 'every mock start option must be one MSW 3 reads').toEqual([]);
  });
});
