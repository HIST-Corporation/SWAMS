// @ts-check

/**
 * Task delete checks — `DELETE /tasks/:id` answers `{ ok: true }`, as the spec
 * describes, and only the owner, a reviewer, a manager or HR may call it. The
 * test makes its own tasks and removes them in `finally`.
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

async function createTask(token, body) {
  const res = await api('post', '/api/v1/tasks').set(auth(token)).send(body);
  assert.equal(res.status, 201, res.text);
  return res.body.record;
}

test('a task delete answers ok for its owner', async () => {
  const staff = await tokenFor('priya@swams.com');
  const other = await tokenFor('prakash@swams.com');
  let taskId = null;

  try {
    const task = await createTask(staff, { title: 'Contract delete task', assigneeId: 'u_priya' });
    taskId = task.id;

    const denied = await api('delete', `/api/v1/tasks/${task.id}`).set(auth(other));
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'not_your_task');

    const res = await api('delete', `/api/v1/tasks/${task.id}`).set(auth(staff));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
    taskId = null;
    assert.equal(await prisma.task.count({ where: { id: task.id } }), 0);

    const again = await api('delete', `/api/v1/tasks/${task.id}`).set(auth(staff));
    assert.equal(again.status, 404);
  } finally {
    if (taskId) await prisma.task.deleteMany({ where: { id: taskId } });
  }
});

test('a task delete needs a session', async () => {
  const res = await api('delete', '/api/v1/tasks/anything');
  assert.equal(res.status, 401);
});
