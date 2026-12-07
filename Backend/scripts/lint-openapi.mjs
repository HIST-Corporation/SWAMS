// @ts-check
/**
 * OpenAPI contract linter (contract row 35).
 *
 * Validates the API contract artifact so the docs and the backend cannot
 * drift. Defaults to `openapi.yaml` next to this script; override with
 * OPENAPI_SPEC.
 *
 * The spec is read with a real YAML parser, so a syntax slip (shorthand
 * `- in: query, name: id`, a quoted scalar with trailing text, a duplicate
 * key) fails here instead of silently passing a text regex.
 *
 * Exit codes: 0 = contract ok, 1 = invalid/partial contract.
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseDocument } from 'yaml';

const __dir = dirname(fileURLToPath(import.meta.url));
const specPath = process.env.OPENAPI_SPEC ?? join(__dir, '..', 'openapi.yaml');

if (!existsSync(specPath)) {
  console.warn(`[openapi:lint] no spec at ${specPath}; nothing to lint`);
  process.exitCode = 0;
  process.exit(0);
}

const raw = readFileSync(specPath, 'utf8');

function die(message) {
  console.error(`[openapi:lint] ${message}`);
  process.exitCode = 1;
}

// Gate 0: the whole document must parse.
const doc = parseDocument(raw);
if (doc.errors.length > 0) {
  die(`${specPath} is not valid YAML:`);
  for (const error of doc.errors) console.error(`  ${error.message}`);
  process.exit(1);
}

/** @type {any} */
const spec = doc.toJS() ?? {};

// Structural gates: document + info + paths sections must be present.
const missing = [];
if (typeof spec.openapi !== 'string' || !/^\d+\.\d+/.test(spec.openapi)) missing.push('openapi version');
if (!spec.info || typeof spec.info !== 'object') missing.push('info');
if (!spec.paths || typeof spec.paths !== 'object' || Object.keys(spec.paths).length === 0) missing.push('paths');
if (missing.length > 0) die(`missing required sections: ${missing.join(', ')}`);

// Smoke-check every documented path for a valid method signature.
const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];
for (const [path, item] of Object.entries(spec.paths ?? {})) {
  if (!path.startsWith('/')) {
    die(`path "${path}" is not a /-prefixed path key`);
    continue;
  }
  if (!item || typeof item !== 'object' || !METHODS.some((method) => item[method])) {
    die(`path "${path}" declares no HTTP method`);
  }
}

if (process.exitCode) process.exit(1);
console.log(`[openapi:lint] OK — ${specPath} (${raw.split(/\r?\n/).length} lines)`);
