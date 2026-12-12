// @ts-check

/**
 * Template create checks — `POST /tasks/templates` answers 201 with the new
 * template, as the spec describes. The finally block deletes the row.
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

test('a template create answers 201 with the row the spec describes', async () => {
  const token = await tokenFor('ramesh@swams.com');
  const manager = await prisma.user.findFirst({ where: { email: 'ramesh@swams.com' }, select: { id: true } });
  assert.ok(manager);
  let templateId = null;

  try {
    const res = await api('post', '/api/v1/tasks/templates')
      .set(auth(token))
      .send({
        name: '  Contract test board  ',
        description: 'From a contract test',
        lanes: [{ id: 'todo', name: 'To do', wipLimit: 2 }],
      });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body), ['template']);

    const template = res.body.template;
    assert.deepEqual(Object.keys(template).sort(), [
      'createdAt',
      'createdBy',
      'description',
      'id',
      'lanes',
      'name',
    ]);
    assert.equal(typeof template.id, 'string');
    assert.equal(template.name, 'Contract test board', 'the name is trimmed');
    assert.equal(template.description, 'From a contract test');
    assert.deepEqual(template.lanes, [{ id: 'todo', name: 'To do', wipLimit: 2 }]);
    assert.equal(template.createdBy, manager.id);
    assert.ok(!Number.isNaN(Date.parse(template.createdAt)));
    templateId = template.id;

    const stored = await prisma.taskTemplate.findUnique({ where: { id: templateId } });
    assert.equal(stored.name, 'Contract test board');
    assert.deepEqual(stored.payload.lanes, [{ id: 'todo', name: 'To do', wipLimit: 2 }]);

    const blank = await api('post', '/api/v1/tasks/templates').set(auth(token)).send({ name: '   ' });
    assert.equal(blank.status, 422);
    assert.equal(blank.body.code, 'invalid_name');
  } finally {
    if (templateId) await prisma.taskTemplate.deleteMany({ where: { id: templateId } });
  }
});

test('a template create stays closed to staff and strangers', async () => {
  const staffToken = await tokenFor('priya@swams.com');

  const denied = await api('post', '/api/v1/tasks/templates').set(auth(staffToken)).send({ name: 'Nope' });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, 'not_allowed');

  const anonymous = await api('post', '/api/v1/tasks/templates').send({ name: 'Nope' });
  assert.equal(anonymous.status, 401);
});
