// @ts-check

/**
 * Lane delete checks — `DELETE /tasks/lanes/:id` answers `{ ok: true }`, as the
 * spec describes. The test makes its own column and removes it in `finally`.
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
const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

test('a lane delete answers ok and drops the column', async () => {
  const manager = await tokenFor('ramesh@swams.com');
  const staff = await tokenFor('priya@swams.com');
  let laneId = null;

  try {
    const lane = await prisma.taskLane.create({
      data: { orgId: 'org_himal', key: 'contract_lane', name: 'Contract lane', wipLimit: 2, position: 99 },
    });
    laneId = lane.id;

    const denied = await api('delete', `/api/v1/tasks/lanes/${lane.id}`).set(auth(staff));
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'not_allowed');

    const res = await api('delete', `/api/v1/tasks/lanes/${lane.id}`).set(auth(manager));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
    assert.equal(await prisma.taskLane.count({ where: { id: lane.id } }), 0);

    const again = await api('delete', `/api/v1/tasks/lanes/${lane.id}`).set(auth(manager));
    assert.equal(again.status, 404);
    assert.equal(again.body.code, 'lane_not_found');
  } finally {
    if (laneId) await prisma.taskLane.deleteMany({ where: { id: laneId } });
  }
});

test('a lane delete needs a session', async () => {
  const res = await api('delete', '/api/v1/tasks/lanes/anything');
  assert.equal(res.status, 401);
});
