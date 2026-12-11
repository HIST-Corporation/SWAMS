// @ts-check

/**
 * Policy checks — the `/attendance/policy` shape the spec describes: the two
 * rules, the workday minutes and the org's sites.
 *
 * Run: `npm test`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');

const app = buildApp();
const api = (method, path) => request(app)[method](path);

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('the policy has the fields the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');

  const res = await api('get', '/api/v1/attendance/policy').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), [
    'allowOverride',
    'requiresLocation',
    'sites',
    'workdayMinutes',
  ]);
  assert.equal(typeof res.body.requiresLocation, 'boolean');
  assert.equal(typeof res.body.allowOverride, 'boolean');
  assert.ok(Number.isInteger(res.body.workdayMinutes), 'workdayMinutes is an integer');
  assert.ok(Array.isArray(res.body.sites), 'sites is an array');

  for (const site of res.body.sites) {
    assert.deepEqual(Object.keys(site).sort(), ['id', 'lat', 'lng', 'name', 'radiusM']);
    assert.equal(typeof site.id, 'string');
    assert.equal(typeof site.name, 'string');
    assert.ok(site.lat === null || typeof site.lat === 'number', 'lat is a number or null');
    assert.ok(site.lng === null || typeof site.lng === 'number', 'lng is a number or null');
    assert.ok(Number.isInteger(site.radiusM), 'radiusM is an integer');
  }
});

test('the policy needs a session', async () => {
  const res = await api('get', '/api/v1/attendance/policy');
  assert.equal(res.status, 401);
});
