// @ts-check

/**
 * Leave request list checks — `GET /leave/requests` returns `{ rows }`, with
 * `employee` outside the mine lens, as the spec describes. The test only reads.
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
const BASE_KEYS = ['days', 'end', 'id', 'note', 'start', 'status', 'submittedAt', 'type'];
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

test('the leave list has the row fields the spec describes', async () => {
  const staffToken = await tokenFor('anita@swams.com');
  const hrToken = await tokenFor('sarah@swams.com');

  const mine = await api('get', '/api/v1/leave/requests?status=mine').set(auth(staffToken));
  assert.equal(mine.status, 200);
  assert.deepEqual(Object.keys(mine.body), ['rows']);
  assert.ok(mine.body.rows.length > 0, 'the seed has a request for Anita');
  for (const row of mine.body.rows) {
    assert.deepEqual(Object.keys(row).sort(), [...BASE_KEYS, ...(row.decidedBy ? ['decidedBy'] : [])].sort());
    assert.equal(row.employee, undefined, 'the mine lens has no employee');
  }

  const all = await api('get', '/api/v1/leave/requests?status=all').set(auth(hrToken));
  assert.equal(all.status, 200);
  assert.ok(all.body.rows.length >= mine.body.rows.length, 'HR sees every request');
  for (const row of all.body.rows) {
    const keys = Object.keys(row).sort();
    assert.ok(BASE_KEYS.every((key) => keys.includes(key)), keys.join(','));
    assert.ok(keys.every((key) => [...BASE_KEYS, 'decidedBy', 'employee'].includes(key)));
    assert.equal(typeof row.id, 'string');
    assert.equal(typeof row.type, 'string');
    assert.ok(date(row.start), row.start);
    assert.ok(date(row.end), row.end);
    assert.ok(Number.isInteger(row.days));
    assert.equal(typeof row.status, 'string');
    assert.ok(row.note === null || typeof row.note === 'string');
    assert.ok(date(row.submittedAt), row.submittedAt);
    assert.equal(typeof row.employee.id, 'string');
    assert.equal(typeof row.employee.name, 'string');
    if (row.decidedBy !== undefined) assert.equal(typeof row.decidedBy, 'string');
  }

  const pending = await api('get', '/api/v1/leave/requests?status=pending').set(auth(hrToken));
  assert.equal(pending.status, 200);
  for (const row of pending.body.rows) assert.equal(row.status, 'pending');
});

test('the leave list needs a session', async () => {
  const res = await api('get', '/api/v1/leave/requests');
  assert.equal(res.status, 401);
});
