// @ts-check

/**
 * Task patch checks — `PATCH /tasks/:id` edits fields and answers `{ record }`,
 * as the spec describes. The test makes its own task and removes it in
 * `finally`.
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

test('a task patch answers the changed task', async () => {
  const staff = await tokenFor('priya@swams.com');
  const other = await tokenFor('prakash@swams.com');
  let taskId = null;

  try {
    const created = await api('post', '/api/v1/tasks')
      .set(auth(staff))
      .send({ title: 'Before the patch', assigneeId: 'u_priya' });
    assert.equal(created.status, 201, created.text);
    taskId = created.body.record.id;

    const denied = await api('patch', `/api/v1/tasks/${taskId}`).set(auth(other)).send({ title: 'Nope' });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'not_your_task');

    const res = await api('patch', `/api/v1/tasks/${taskId}`)
      .set(auth(staff))
      .send({ title: '  After the patch  ', priority: 'high' });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['record']);
    assert.equal(res.body.record.id, taskId);
    assert.equal(res.body.record.title, 'After the patch', 'the title is trimmed');
    assert.equal(res.body.record.priority, 'high');

    const stored = await prisma.task.findUnique({ where: { id: taskId } });
    assert.equal(stored.title, 'After the patch');
    assert.equal(stored.priority, 'high');

    const badPriority = await api('patch', `/api/v1/tasks/${taskId}`).set(auth(staff)).send({ priority: 'urgent' });
    assert.equal(badPriority.status, 422);
    assert.equal(badPriority.body.code, 'invalid_priority');

    const empty = await api('patch', `/api/v1/tasks/${taskId}`).set(auth(staff)).send({});
    assert.equal(empty.status, 422);
    assert.equal(empty.body.code, 'invalid_patch');
  } finally {
    if (taskId) await prisma.task.deleteMany({ where: { id: taskId } });
  }
});

test('a task patch needs a session', async () => {
  const res = await api('patch', '/api/v1/tasks/anything').send({ title: 'Nope' });
  assert.equal(res.status, 401);
});
