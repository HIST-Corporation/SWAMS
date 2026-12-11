// @ts-check

/**
 * Holiday checks — `GET /leave/holidays` returns the org holiday rows as
 * `{ date, name }`, oldest first, as the spec describes. The test only reads.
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

test('the holiday list has the row fields the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');

  const res = await api('get', '/api/v1/leave/holidays').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body), ['rows']);
  assert.ok(Array.isArray(res.body.rows));
  assert.ok(res.body.rows.length > 0, 'the seed has holidays');

  let previous = '';
  for (const row of res.body.rows) {
    assert.deepEqual(Object.keys(row).sort(), ['date', 'name']);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(row.date), row.date);
    assert.equal(typeof row.name, 'string');
    assert.ok(row.name.length > 0);
    assert.ok(row.date >= previous, 'rows are oldest first');
    previous = row.date;
  }
});

test('the holiday list needs a session', async () => {
  const res = await api('get', '/api/v1/leave/holidays');
  assert.equal(res.status, 401);
});
