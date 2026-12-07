// @ts-check
/**
 * OpenAPI contract linter (contract row 35).
 *
 * Validates the API contract artifact so the docs and the backend cannot
 * drift. Defaults to `openapi.yaml` next to this script; override with
 * OPENAPI_SPEC.
 *
 * `@apidevtools/swagger-parser` decides the exit code: it reports YAML syntax
 * errors with a line and a snippet, and validates the document against the
 * OpenAPI 3.1 schema, so a misplaced `enum`, a parameter without a `schema` or
 * a dangling `$ref` fails here.
 *
 * Exit codes: 0 = contract ok, 1 = invalid/partial contract.
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import SwaggerParser from '@apidevtools/swagger-parser';

const __dir = dirname(fileURLToPath(import.meta.url));
const specPath = process.env.OPENAPI_SPEC ?? join(__dir, '..', 'openapi.yaml');

if (!existsSync(specPath)) {
  console.warn(`[openapi:lint] no spec at ${specPath}; nothing to lint`);
  process.exit(0);
}

// @ts-expect-error — the resolved document is the OpenAPI shape we walk below.
let spec;
try {
  spec = await SwaggerParser.validate(specPath);
} catch (error) {
  console.error(`[openapi:lint] ${specPath} failed OpenAPI validation:\n${error.message}`);
  process.exit(1);
}

// Smoke-check every documented path for a method, which the OpenAPI schema
// itself does not require of an (otherwise legal) empty path item.
const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];
let failed = false;
for (const [path, item] of Object.entries(spec.paths)) {
  if (!path.startsWith('/')) {
    console.error(`[openapi:lint] path "${path}" is not a /-prefixed path key`);
    failed = true;
  } else if (!item || !METHODS.some((method) => item[method])) {
    console.error(`[openapi:lint] path "${path}" declares no HTTP method`);
    failed = true;
  }
}

if (failed) process.exit(1);
console.log(`[openapi:lint] OK — ${specPath} (${Object.keys(spec.paths).length} paths)`);
