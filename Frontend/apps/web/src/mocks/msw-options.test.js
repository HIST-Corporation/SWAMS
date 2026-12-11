import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * MSW 3 renamed the unhandled-request option to `onUnhandledFrame`. It ignores
 * the old name without an error, so a stale call would pass every test and
 * still let unhandled requests through. This test reads every call to
 * `server.listen(...)` and `worker.start(...)` in `src` and fails on any option
 * this version does not support — every key in the object, not just the first.
 */
const SRC = fileURLToPath(new URL('..', import.meta.url));
const SUPPORTED = new Set(['onUnhandledFrame']);
const CALL = /(?:server\.listen|worker\.start)\(\s*\{/g;

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(js|jsx)$/.test(entry.name) ? [path] : [];
  });
}

/** The index of the quote that ends the string at `start`. */
function endOfString(text, start) {
  const quote = text[start];
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === '\\') {
      i += 1;
    } else if (text[i] === quote) {
      return i;
    }
  }
  return text.length - 1;
}

/** Skip a comment that starts at `start`; returns the index of its last char. */
function endOfComment(text, start) {
  if (text[start + 1] === '/') {
    const end = text.indexOf('\n', start);
    return end === -1 ? text.length - 1 : end;
  }
  const end = text.indexOf('*/', start);
  return end === -1 ? text.length - 1 : end + 1;
}

/** Every key at the top level of an options object, ignoring nested values. */
function topLevelKeys(body) {
  const keys = [];
  let depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (char === "'" || char === '"' || char === '`') {
      i = endOfString(body, i);
      continue;
    }
    if (char === '/' && (body[i + 1] === '/' || body[i + 1] === '*')) {
      i = endOfComment(body, i);
      continue;
    }
    if (char === '{') {
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth -= 1;
      continue;
    }
    if (depth !== 0 || !/[A-Za-z_$]/.test(char)) continue;
    if (i > 0 && !/[\s,{]/.test(body[i - 1])) continue;
    const key = /^([A-Za-z_$][\w$]*)\s*:/.exec(body.slice(i));
    if (!key) continue;
    keys.push(key[1]);
    i += key[0].length - 1;
  }
  return keys;
}

/** The option keys of every start call in one file's text. */
function startOptionKeys(text) {
  const keys = [];
  for (const call of text.matchAll(CALL)) {
    let depth = 0;
    let i = call.index + call[0].length - 1;
    const start = i;
    for (; i < text.length; i += 1) {
      const char = text[i];
      if (char === "'" || char === '"' || char === '`') {
        i = endOfString(text, i);
      } else if (char === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
        i = endOfComment(text, i);
      } else if (char === '{') {
        depth += 1;
      } else if (char === '}' && --depth === 0) {
        break;
      }
    }
    keys.push(...topLevelKeys(text.slice(start + 1, i)));
  }
  return keys;
}

describe('MSW option names', () => {
  it('passes only option names this MSW version reads', () => {
    const unknown = [];
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, 'utf8');
      for (const key of startOptionKeys(text)) {
        if (!SUPPORTED.has(key)) {
          unknown.push(`${relative(SRC, file).replaceAll('\\', '/')}: ${key}`);
        }
      }
    }
    expect(unknown, 'every mock start option must be one MSW 3 reads').toEqual([]);
  });
});
