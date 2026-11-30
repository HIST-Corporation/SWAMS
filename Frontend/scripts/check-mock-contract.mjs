#!/usr/bin/env node
/**
 * Mock ↔ OpenAPI contract check.
 *
 * The frontend's MSW handlers are its executable understanding of the API, so a
 * handler for an endpoint the backend contract does not describe is either a
 * missing contract row or an invented endpoint. This compares every registered
 * handler with `Backend/openapi.yaml`:
 *
 *   - mocked, absent from the spec        → new ones fail
 *   - mocked method the spec does not list → new ones fail
 *   - in the spec, not mocked             → reported (frontend not built yet)
 *
 * The spec is currently behind the frontend (34 paths vs 86 mocked), so known
 * gaps live in `docs/api-contract/mock-vs-openapi.gaps.json`. That baseline may
 * only shrink: a new endpoint has to be added to the spec, or to the baseline
 * with a reason, in the same change that adds the handler.
 *
 *   node scripts/check-mock-contract.mjs            # verify
 *   node scripts/check-mock-contract.mjs --write    # regenerate the baseline
 *
 * Exit code 1 on a new gap. Runs in `pnpm lint`.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = join(ROOT, '..', 'Backend', 'openapi.yaml');
const BASELINE = join(ROOT, 'docs', 'api-contract', 'mock-vs-openapi.gaps.json');
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

/** Params differ only in name between the spec (`{id}`) and MSW (`:id`). */
function normalize(path) {
  return path
    .split('?')[0]
    .replace(/\/:(?:\w+)/g, '/{}')
    .replace(/\/\{[^}]+\}/g, '/{}')
    .replace(/\/+$/, '');
}

/** Paths and methods from the OpenAPI document's `paths:` block. */
function readSpec() {
  if (!existsSync(SPEC)) {
    console.error(`check-mock-contract: no spec at ${relative(ROOT, SPEC)}`);
    process.exit(1);
  }
  const paths = new Map();
  let current = null;
  let inPaths = false;

  for (const line of readFileSync(SPEC, 'utf8').split(/\r?\n/)) {
    if (/^paths:\s*$/.test(line)) {
      inPaths = true;
      continue;
    }
    if (inPaths && /^\S/.test(line)) inPaths = false; // next top-level key
    if (!inPaths) continue;

    const path = line.match(/^ {2}(\/[^:]*):\s*$/);
    if (path) {
      current = normalize(path[1]);
      if (!paths.has(current)) paths.set(current, new Set());
      continue;
    }
    const method = line.match(/^ {4}([a-z]+):\s*$/);
    if (method && current && METHODS.includes(method[1])) paths.get(current).add(method[1]);
  }

  // A silent parse failure would turn this check into a no-op.
  if (paths.size < 30) {
    console.error(
      `check-mock-contract: parsed only ${paths.size} paths from ${relative(ROOT, SPEC)}; the spec format changed`,
    );
    process.exit(1);
  }
  return paths;
}

/** Every `mocks/handlers.js` under `src/` — tracked or not, as the app sees them. */
function handlerFiles(dir, acc = []) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return acc;
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) handlerFiles(full, acc);
    else if (full.replace(/\\/g, '/').endsWith('/mocks/handlers.js')) acc.push(full);
  }
  return acc;
}

/** Every `http.<method>(`${API}/path`)` in a feature's handlers. */
function readMocks() {
  const files = handlerFiles(join(ROOT, 'apps', 'web', 'src')).sort();

  const paths = new Map();
  const re = new RegExp(`http\\.(${METHODS.join('|')})\\(\\s*\`\\$\\{API\\}([^\`]*)\``, 'g');

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const hit of source.matchAll(re)) {
      const [, method, raw] = hit;
      const path = normalize(raw);
      if (!paths.has(path)) paths.set(path, new Set());
      paths.get(path).add(method);
    }
  }

  if (paths.size < 30) {
    console.error(`check-mock-contract: parsed only ${paths.size} handlers; the handler pattern changed`);
    process.exit(1);
  }
  return paths;
}

const spec = readSpec();
const mocks = readMocks();

/** @type {string[]} */
const missingFromSpec = [];
/** @type {string[]} */
const methodGaps = [];

for (const [path, methods] of mocks) {
  const specMethods = spec.get(path);
  if (!specMethods) {
    for (const method of methods) missingFromSpec.push(`${method} ${path}`);
    continue;
  }
  for (const method of methods) {
    if (!specMethods.has(method)) methodGaps.push(`${method} ${path}`);
  }
}

missingFromSpec.sort();
methodGaps.sort();

const specNotMocked = [...spec]
  .filter(([path]) => !mocks.has(path))
  .map(([path, methods]) => `${[...methods].join(',')} ${path}`)
  .sort();

if (process.argv.includes('--write')) {
  const baseline = {
    note: 'Known gaps between the frontend MSW handlers and Backend/openapi.yaml. This list may only shrink: add the endpoint to the spec (preferred) or here with a reason.',
    spec: relative(ROOT, SPEC).replace(/\\/g, '/'),
    generatedAt: new Date().toISOString().slice(0, 10),
    missingFromSpec,
    methodGaps,
  };
  writeFileSync(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(
    `check-mock-contract: wrote ${relative(ROOT, BASELINE)} (${missingFromSpec.length} missing, ${methodGaps.length} method gaps)`,
  );
  process.exit(0);
}

if (!existsSync(BASELINE)) {
  console.error(
    `check-mock-contract: no baseline at ${relative(ROOT, BASELINE)}; run this script with --write`,
  );
  process.exit(1);
}

const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
const knownMissing = new Set(baseline.missingFromSpec ?? []);
const knownMethodGaps = new Set(baseline.methodGaps ?? []);

const newMissing = missingFromSpec.filter((entry) => !knownMissing.has(entry));
const newMethodGaps = methodGaps.filter((entry) => !knownMethodGaps.has(entry));
const resolved = [
  ...[...knownMissing].filter((entry) => !missingFromSpec.includes(entry)),
  ...[...knownMethodGaps].filter((entry) => !methodGaps.includes(entry)),
];

if (newMissing.length > 0 || newMethodGaps.length > 0) {
  const lines = [];
  for (const entry of newMissing) lines.push(`${entry}  (mocked, absent from the spec)`);
  for (const entry of newMethodGaps) lines.push(`${entry}  (spec lacks this method)`);
  console.error(
    'check-mock-contract: mock handlers disagree with Backend/openapi.yaml:\n  ' +
      lines.join('\n  ') +
      '\n\nAdd the endpoint to Backend/openapi.yaml, or record it in ' +
      relative(ROOT, BASELINE) +
      ' (with a reason) and rerun with --write.',
  );
  process.exit(1);
}

if (resolved.length > 0) {
  console.log(
    `check-mock-contract: ${resolved.length} baseline gap(s) no longer exist — rerun with --write to shrink the baseline`,
  );
}

console.log(
  `check-mock-contract: ok (${mocks.size} mocked paths, ${spec.size} in spec, ` +
    `${knownMissing.size} known gaps, ${knownMethodGaps.size} known method gaps, ` +
    `${specNotMocked.length} spec paths not mocked)`,
);
