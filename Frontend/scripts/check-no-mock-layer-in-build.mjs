#!/usr/bin/env node
/**
 * Production-build guard: a normal build must carry no mock server.
 *
 * MSW is a development dependency of the *source*, but it also renders data:
 * if it reaches a deployed bundle it can answer real API calls with fixtures.
 * `apps/web/vite.config.js` stubs the mock entry out unless `VITE_MOCK=1` was
 * set at build time; this proves it from the artifact instead of trusting config.
 *
 *   node scripts/check-no-mock-layer-in-build.mjs        # normal build
 *   MOCK_LAYER_EXPECTED=1 node scripts/...               # the opt-in demo build
 *
 * Exit code 1 on a violation. Runs after `pnpm --filter @swams/web build`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'apps', 'web', 'dist');
const EXPECT_MOCKS = process.env.MOCK_LAYER_EXPECTED === '1';

/**
 * MSW's own code. `MOCKING_ENABLED` / `MOCK_ACTIVATE` are deliberately absent:
 * they are SWAMS' worker protocol strings, which belong to the arming glue and
 * are inert without the mock layer (a page can only be armed if one exists).
 */
const MARKERS = ['setupWorker', '@mswjs', 'Mock Service Worker'];
const WORKER_FILE = join(DIST, 'mockServiceWorker.js');

if (!existsSync(DIST)) {
  console.error(`check-no-mock-layer: no build at ${relative(ROOT, DIST)}; run the web build first`);
  process.exit(1);
}

/** @param {string} dir @param {string[]} acc */
function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const files = walk(DIST);
const jsFiles = files.filter((file) => file.endsWith('.js'));
const hits = [];

for (const file of jsFiles) {
  const source = readFileSync(file, 'utf8');
  const found = MARKERS.filter((marker) => source.includes(marker));
  if (found.length > 0) {
    hits.push(`${relative(ROOT, file)} (${found.join(', ')}, ${Math.round(statSync(file).size / 1024)} KB)`);
  }
}

const hasWorkerFile = existsSync(WORKER_FILE);

if (EXPECT_MOCKS) {
  const missing = [];
  if (hits.length === 0) missing.push('no MSW code in any chunk');
  if (!hasWorkerFile) missing.push('no dist/mockServiceWorker.js');
  if (missing.length > 0) {
    console.error(
      'check-no-mock-layer: MOCK_LAYER_EXPECTED=1 but the demo build is not complete:\n  ' +
        missing.join('\n  '),
    );
    process.exit(1);
  }
  console.log(`check-no-mock-layer: opt-in demo build carries MSW (${hits.length} chunk(s) + worker)`);
  process.exit(0);
}

if (hits.length > 0 || hasWorkerFile) {
  const found = [...hits];
  if (hasWorkerFile) found.push(`${relative(ROOT, WORKER_FILE)} (MSW worker script)`);
  console.error(
    'check-no-mock-layer: the production build contains the mock layer:\n  ' +
      found.join('\n  ') +
      '\n\nBuild with VITE_MOCK unset for a real deployment, or VITE_MOCK=1 for a demo build.',
  );
  process.exit(1);
}

console.log(`check-no-mock-layer: ok (${jsFiles.length} chunks, no MSW)`);
