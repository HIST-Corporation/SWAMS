import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * MSW 3 renamed the unhandled-request option to `onUnhandledFrame`. It ignores
 * the old name without an error, so a stale call would pass every test and
 * still let unhandled requests through. These tests read every call to
 * `server.listen(...)` and `worker.start(...)` in `src`, and fail on any option
 * the installed MSW does not declare — so a future rename fails here too.
 */
const SRC = fileURLToPath(new URL('..', import.meta.url));
const CALL = /(?:server\.listen|worker\.start)\(\s*\{/g;
const SUPPORTED = new Set(['onUnhandledFrame']);

const require = createRequire(import.meta.url);
const MSW_ROOT = dirname(require.resolve('msw/package.json'));
const MSW_VERSION = JSON.parse(readFileSync(join(MSW_ROOT, 'package.json'), 'utf8')).version;

function files(dir, pattern) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path, pattern);
    return pattern.test(entry.name) ? [path] : [];
  });
}

/** Every top-level option key of each start call in one file's text. */
function startOptionKeys(text) {
  const keys = [];
  for (const call of text.matchAll(CALL)) {
    // The regex ends on the object's `{`, so the object is at depth 1.
    for (let i = call.index + call[0].length, depth = 1; i < text.length && depth > 0; i += 1) {
      const char = text[i];
      if (char === '{') {
        depth += 1;
      } else if (char === '}') {
        depth -= 1;
      } else if (depth === 1 && /[A-Za-z_$]/.test(char) && /[\s,{]/.test(text[i - 1])) {
        const key = /^([A-Za-z_$][\w$]*)\s*:/.exec(text.slice(i));
        if (key) {
          keys.push(key[1]);
          i += key[0].length - 1;
        }
      }
    }
  }
  return keys;
}

describe('MSW option names', () => {
  it('passes only option names this MSW version reads', () => {
    const unknown = [];
    for (const file of files(SRC, /\.(js|jsx)$/)) {
      const text = readFileSync(file, 'utf8');
      for (const key of startOptionKeys(text)) {
        if (!SUPPORTED.has(key)) {
          unknown.push(`${relative(SRC, file).replaceAll('\\', '/')}: ${key}`);
        }
      }
    }
    expect(unknown, 'every mock start option must be one MSW 3 reads').toEqual([]);
  });

  it('names an option the installed MSW declares', () => {
    const types = files(MSW_ROOT, /\.d\.ts$/).map((file) => readFileSync(file, 'utf8'));
    const declared = types.join('\n');
    for (const option of SUPPORTED) {
      expect(declared.includes(`${option}?:`), `MSW ${MSW_VERSION} must declare ${option}`).toBe(
        true,
      );
    }
  });
});
