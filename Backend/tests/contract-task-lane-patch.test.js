// @ts-check

/**
 * Lane patch checks — `PATCH /tasks/lanes/:id` renames, reorders or sets the WIP
 * limit and answers `{ record }`, as the spec describes. The test makes its own
 * column and removes it in `finally`.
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

test('a lane patch answers the changed column', async () => {
  const manager = await tokenFor('ramesh@swams.com');
  const staff = await tokenFor('priya@swams.com');
  let laneId = null;

  try {
    const lane = await prisma.taskLane.create({
      data: { orgId: 'org_himal', key: 'contract_patch_lane', name: 'First name', wipLimit: 1, position: 98 },
    });
    laneId = lane.id;

    const denied = await api('patch', `/api/v1/tasks/lanes/${lane.id}`).set(auth(staff)).send({ name: 'Nope' });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'not_allowed');

    const res = await api('patch', `/api/v1/tasks/lanes/${lane.id}`)
      .set(auth(manager))
      .send({ name: 'Renamed lane', wipLimit: 3, index: 5 });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['record']);
    assert.deepEqual(Object.keys(res.body.record).sort(), ['id', 'name', 'wipLimit']);
    assert.equal(res.body.record.id, lane.key, 'the row id is the column key');
    assert.equal(res.body.record.name, 'Renamed lane');
    assert.equal(res.body.record.wipLimit, 3);

    const stored = await prisma.taskLane.findUnique({ where: { id: lane.id } });
    assert.equal(stored.name, 'Renamed lane');
    assert.equal(stored.wipLimit, 3);
    assert.equal(stored.position, 5);

    const cleared = await api('patch', `/api/v1/tasks/lanes/${lane.id}`).set(auth(manager)).send({ name: '', wipLimit: null });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.record.name, null, 'a blank name restores the standard label');
    assert.equal(cleared.body.record.wipLimit, null);

    const badWip = await api('patch', `/api/v1/tasks/lanes/${lane.id}`).set(auth(manager)).send({ wipLimit: 0 });
    assert.equal(badWip.status, 422);
    assert.equal(badWip.body.code, 'invalid_wip');

    const empty = await api('patch', `/api/v1/tasks/lanes/${lane.id}`).set(auth(manager)).send({});
    assert.equal(empty.status, 422);
    assert.equal(empty.body.code, 'invalid_patch');
  } finally {
    if (laneId) await prisma.taskLane.deleteMany({ where: { id: laneId } });
  }
});

test('a lane patch needs a session', async () => {
  const res = await api('patch', '/api/v1/tasks/lanes/anything').send({ name: 'Nope' });
  assert.equal(res.status, 401);
});
