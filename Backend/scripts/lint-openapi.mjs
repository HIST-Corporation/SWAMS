// @ts-check
/**
 * OpenAPI contract linter (contract row 35).
 *
 * Validates the API contract artifact so the docs and the backend cannot
 * drift. Defaults to `openapi.yaml` next to this script; override with
 * OPENAPI_SPEC.
 *
 * Two gates, so the spec has to be real OpenAPI and not just real YAML:
 *   1. a YAML parse (clear syntax errors with line numbers),
 *   2. `@apidevtools/swagger-parser` validating the document against the
 *      OpenAPI 3.1 schema — a parameter with no `schema`, an `enum` on the
 *      parameter instead of its schema, a dangling `$ref`.
 *
 * Exit codes: 0 = contract ok, 1 = invalid/partial contract.
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseDocument } from 'yaml';
import SwaggerParser from '@apidevtools/swagger-parser';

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

// Gate 1: the whole document must parse.
const doc = parseDocument(raw);
if (doc.errors.length > 0) {
  die(`${specPath} is not valid YAML:`);
  for (const error of doc.errors) console.error(`  ${error.message}`);
  process.exit(1);
}

/** @type {any} */
const spec = doc.toJS() ?? {};

// Smoke-check every documented path for a method, which the OpenAPI schema
// itself does not require of an (otherwise legal) empty path item.
const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];
for (const [path, item] of Object.entries(spec.paths ?? {})) {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    die(`path "${path}" is not a /-prefixed path key`);
    continue;
  }
  if (!item || typeof item !== 'object' || !METHODS.some((method) => item[method])) {
    die(`path "${path}" declares no HTTP method`);
  }
}

// Gate 2: the document must be valid OpenAPI, not merely well-formed YAML.
try {
  await SwaggerParser.validate(specPath);
} catch (error) {
  die(`${specPath} is not valid OpenAPI:\n${error.message}`);
}

if (process.exitCode) process.exit(1);
console.log(`[openapi:lint] OK — ${specPath} (${raw.split(/\r?\n/).length} lines)`);
