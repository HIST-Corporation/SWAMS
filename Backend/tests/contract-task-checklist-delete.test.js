// @ts-check

/**
 * Checklist delete checks — `DELETE /tasks/:id/checklist/:itemId` answers the
 * task without that item, as the spec describes. The test makes its own task
 * and item, and removes them in `finally`.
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

test('a checklist delete returns the task without that item', async () => {
  const staff = await tokenFor('priya@swams.com');
  let taskId = null;

  try {
    const created = await api('post', '/api/v1/tasks').set(auth(staff)).send({ title: 'Checklist delete task' });
    assert.equal(created.status, 201, created.text);
    taskId = created.body.record.id;
    const item = await prisma.taskChecklistItem.create({
      data: { taskId, title: 'Contract item', done: false },
    });

    const res = await api('delete', `/api/v1/tasks/${taskId}/checklist/${item.id}`).set(auth(staff));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['record']);
    assert.equal(res.body.record.id, taskId);
    assert.equal(await prisma.taskChecklistItem.count({ where: { id: item.id } }), 0);

    const again = await api('delete', `/api/v1/tasks/${taskId}/checklist/${item.id}`).set(auth(staff));
    assert.equal(again.status, 404);
    assert.equal(again.body.code, 'item_not_found');
  } finally {
    if (taskId) await prisma.task.deleteMany({ where: { id: taskId } });
  }
});

test('a checklist delete needs a session', async () => {
  const res = await api('delete', '/api/v1/tasks/a/checklist/b');
  assert.equal(res.status, 401);
});
