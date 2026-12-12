// @ts-check

/**
 * Leave balance checks — `GET /leave/balance` returns one row per active leave
 * type with `{ type, entitled, used, pending, remaining }`, as the spec
 * describes. The test only reads.
 *
 * Run: `npm test`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

const app = buildApp();
const api = (method, path) => request(app)[method](path);

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('the leave balance has the row fields the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');

  const types = await prisma.leaveType.findMany({ where: { active: true }, select: { key: true, entitled: true } });

  const res = await api('get', '/api/v1/leave/balance').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body), ['rows']);
  assert.ok(Array.isArray(res.body.rows));
  assert.deepEqual(
    res.body.rows.map((row) => row.type).sort(),
    types.map((type) => type.key).sort(),
    'one row per active leave type',
  );

  for (const row of res.body.rows) {
    assert.deepEqual(Object.keys(row).sort(), ['entitled', 'pending', 'remaining', 'type', 'used']);
    assert.equal(typeof row.type, 'string');
    assert.ok(Number.isInteger(row.entitled) && row.entitled >= 0);
    assert.ok(Number.isInteger(row.used) && row.used >= 0);
    assert.ok(Number.isInteger(row.pending) && row.pending >= 0);
    assert.equal(row.remaining, Math.max(0, row.entitled - row.used - row.pending));
    const type = types.find((entry) => entry.key === row.type);
    assert.equal(row.entitled, type.entitled, 'entitled comes from the leave type');
  }
});

test('the leave balance needs a session', async () => {
  const res = await api('get', '/api/v1/leave/balance');
  assert.equal(res.status, 401);
});
