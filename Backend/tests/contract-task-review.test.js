// @ts-check

/**
 * Task review and dependency checks — who may sign off work, and the rule that
 * a task cannot finish while something it waits on is still open.
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * Creates its own tasks in the seeded test database and deletes them (edges
 * cascade) in `finally`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

const app = buildApp();
const api = {
  get: (path) => request(app).get(path),
  post: (path) => request(app).post(path),
  patch: (path) => request(app).patch(path),
  delete: (path) => request(app).delete(path),
};

const MANAGER = 'ramesh@swams.com';
const STAFF = 'priya@swams.com';

const tokens = new Map();
async function tokenFor(email) {
  if (!tokens.has(email)) {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email, password: 'password' })
      .set('Accept', 'application/json');
    assert.equal(res.status, 200, `login failed for ${email}`);
    tokens.set(email, res.body.accessToken);
  }
  return tokens.get(email);
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function createTask(token, body) {
  const res = await api.post('/api/v1/tasks').set(auth(token)).send(body);
  assert.equal(res.status, 201, res.text);
  return res.body.record;
}

test('task review: the outcome is recorded by someone other than the assignee', async () => {
  const manager = await tokenFor(MANAGER);
  const staff = await tokenFor(STAFF);
  const ids = [];

  try {
    const task = await createTask(staff, { title: 'Review contract task', assigneeId: 'u_priya' });
    ids.push(task.id);
    assert.deepEqual(task.review, { status: 'none', by: null, at: null });
    assert.deepEqual(task.dependencies, { blockedBy: [], blocks: 0 });

    const own = await api.post(`/api/v1/tasks/${task.id}/review`).set(auth(staff)).send({ status: 'approved' });
    assert.equal(own.status, 403, 'staff hold no review authority');

    const requested = await api
      .post(`/api/v1/tasks/${task.id}/review`)
      .set(auth(manager))
      .send({ status: 'changes_requested' });
    assert.equal(requested.status, 422);
    assert.equal(requested.body.code, 'note_required');

    const approved = await api
      .post(`/api/v1/tasks/${task.id}/review`)
      .set(auth(manager))
      .send({ status: 'approved' });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.record.review.status, 'approved');
    assert.equal(approved.body.record.review.by.id, 'u_ramesh');
    assert.ok(approved.body.record.review.at);

    const changed = await api
      .post(`/api/v1/tasks/${task.id}/review`)
      .set(auth(manager))
      .send({ status: 'changes_requested', note: 'Add the export step.' });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.record.review.status, 'changes_requested');
    assert.equal(changed.body.record.note, 'Add the export step.');

    const bad = await api
      .post(`/api/v1/tasks/${task.id}/review`)
      .set(auth(manager))
      .send({ status: 'shipped' });
    assert.equal(bad.status, 422);
    assert.equal(bad.body.code, 'invalid_status');

    // A manager may not review their own task either.
    const mine = await createTask(manager, { title: 'Manager own task' });
    ids.push(mine.id);
    assert.equal(mine.assignee.id, 'u_ramesh');
    const selfReview = await api
      .post(`/api/v1/tasks/${mine.id}/review`)
      .set(auth(manager))
      .send({ status: 'approved' });
    assert.equal(selfReview.status, 403);
    assert.equal(selfReview.body.code, 'own_work');
  } finally {
    if (ids.length > 0) await prisma.task.deleteMany({ where: { id: { in: ids } } });
    await prisma.auditLog.deleteMany({ where: { entity: 'tasks' } });
  }
});

test('task dependencies: an open blocker refuses Done until it is finished', async () => {
  const manager = await tokenFor(MANAGER);
  const ids = [];

  try {
    const blocker = await createTask(manager, { title: 'Blocker task', lane: 'in_progress' });
    const waiting = await createTask(manager, { title: 'Waiting task' });
    ids.push(blocker.id, waiting.id);

    const self = await api
      .post(`/api/v1/tasks/${waiting.id}/dependencies`)
      .set(auth(manager))
      .send({ dependsOnId: waiting.id });
    assert.equal(self.status, 422);
    assert.equal(self.body.code, 'self_dependency');

    const unknown = await api
      .post(`/api/v1/tasks/${waiting.id}/dependencies`)
      .set(auth(manager))
      .send({ dependsOnId: 'task_nobody' });
    assert.equal(unknown.status, 422);
    assert.equal(unknown.body.code, 'unknown_task');

    const edge = await api
      .post(`/api/v1/tasks/${waiting.id}/dependencies`)
      .set(auth(manager))
      .send({ dependsOnId: blocker.id });
    assert.equal(edge.status, 201);
    assert.deepEqual(edge.body.record.dependencies.blockedBy, [
      { id: blocker.id, title: 'Blocker task', lane: 'in_progress', closed: false },
    ]);
    assert.equal(edge.body.record.dependencies.blocks, 0);

    const blockerNow = await api.get('/api/v1/tasks').set(auth(manager));
    const blockerRow = blockerNow.body.rows.find((row) => row.id === blocker.id);
    assert.equal(blockerRow.dependencies.blocks, 1, 'the other side of the edge is visible too');

    const repeat = await api
      .post(`/api/v1/tasks/${waiting.id}/dependencies`)
      .set(auth(manager))
      .send({ dependsOnId: blocker.id });
    assert.equal(repeat.status, 422);
    assert.equal(repeat.body.code, 'already_depends');

    const cycle = await api
      .post(`/api/v1/tasks/${blocker.id}/dependencies`)
      .set(auth(manager))
      .send({ dependsOnId: waiting.id });
    assert.equal(cycle.status, 422);
    assert.equal(cycle.body.code, 'dependency_cycle');

    const earlyDone = await api
      .patch(`/api/v1/tasks/${waiting.id}`)
      .set(auth(manager))
      .send({ lane: 'done' });
    assert.equal(earlyDone.status, 422);
    assert.equal(earlyDone.body.code, 'blocked_by_open_task');
    assert.match(earlyDone.body.message, /Blocker task/);

    // Finishing the blocker opens the way.
    const finished = await api
      .patch(`/api/v1/tasks/${blocker.id}`)
      .set(auth(manager))
      .send({ lane: 'done' });
    assert.equal(finished.status, 200);

    const nowDone = await api
      .patch(`/api/v1/tasks/${waiting.id}`)
      .set(auth(manager))
      .send({ lane: 'done' });
    assert.equal(nowDone.status, 200);
    assert.equal(nowDone.body.record.lane, 'done');

    const removed = await api
      .delete(`/api/v1/tasks/${waiting.id}/dependencies/${blocker.id}`)
      .set(auth(manager));
    assert.equal(removed.status, 200);
    assert.deepEqual(removed.body.record.dependencies.blockedBy, []);
  } finally {
    if (ids.length > 0) await prisma.task.deleteMany({ where: { id: { in: ids } } });
    await prisma.auditLog.deleteMany({ where: { entity: 'tasks' } });
  }
});
