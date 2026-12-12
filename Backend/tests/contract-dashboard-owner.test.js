// @ts-check

/**
 * Owner dashboard checks — `GET /dashboard/owner` returns org counters, headcount
 * by department and the approvals inbox, as the spec describes. The test only
 * reads.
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
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

test('the owner dashboard has the fields the spec describes', async () => {
  const token = await tokenFor('aarav@swams.com');

  const res = await api('get', '/api/v1/dashboard/owner').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['approvals', 'asOf', 'departments', 'org', 'scope']);
  assert.ok(date(res.body.asOf), res.body.asOf);
  assert.equal(res.body.scope, 'organization');

  const org = res.body.org;
  assert.deepEqual(Object.keys(org).sort(), ['headcount', 'onSite', 'pendingCorrections', 'pendingLeave', 'rate']);
  for (const key of ['headcount', 'onSite', 'pendingCorrections', 'pendingLeave']) {
    assert.ok(Number.isInteger(org[key]) && org[key] >= 0, `${key} is a count`);
  }
  assert.equal(typeof org.rate, 'number');

  assert.ok(res.body.departments.length > 0);
  for (const dept of res.body.departments) {
    assert.deepEqual(Object.keys(dept).sort(), ['headcount', 'id', 'name']);
    assert.equal(typeof dept.id, 'string');
    assert.equal(typeof dept.name, 'string');
    assert.ok(Number.isInteger(dept.headcount) && dept.headcount >= 0);
  }

  assert.deepEqual(Object.keys(res.body.approvals).sort(), ['pendingCorrections', 'pendingLeave']);
  assert.equal(res.body.approvals.pendingLeave, org.pendingLeave);
  assert.equal(res.body.approvals.pendingCorrections, org.pendingCorrections);
});

test('the owner dashboard stays closed to staff', async () => {
  const token = await tokenFor('priya@swams.com');

  const denied = await api('get', '/api/v1/dashboard/owner').set(auth(token));
  assert.equal(denied.status, 403);

  const anonymous = await api('get', '/api/v1/dashboard/owner');
  assert.equal(anonymous.status, 401);
});
