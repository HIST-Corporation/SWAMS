// @ts-check

/**
 * Projects contract checks — the portfolio a session may see, each project's
 * milestones and risks, and the edits that stay inside the session's scope.
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * Targets the seeded test database. Anything created is deleted in `finally`
 * so a rerun starts from the seed.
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
};

const MANAGER = 'ramesh@swams.com';
const HR = 'sarah@swams.com';
const OWNER = 'aarav@swams.com';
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

const ROW_KEYS = [
  'department',
  'description',
  'dueDate',
  'id',
  'lead',
  'milestones',
  'name',
  'risks',
  'startDate',
  'status',
];

test('projects: the portfolio is the session’s scope, not a query', async () => {
  const manager = await tokenFor(MANAGER);
  const res = await api.get('/api/v1/projects').set(auth(manager));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body), ['rows']);
  assert.ok(res.body.rows.length > 0, 'the seed places projects in Engineering');

  const engineering = await prisma.department.findFirst({
    where: { name: 'Engineering' },
    select: { id: true },
  });
  assert.ok(engineering);
  for (const row of res.body.rows) {
    assert.deepEqual(Object.keys(row).sort(), ROW_KEYS);
    assert.ok(row.department === null || row.department.id === engineering.id, 'no other department leaks in');
    assert.deepEqual(Object.keys(row.milestones).sort(), ['done', 'total']);
    assert.deepEqual(Object.keys(row.risks).sort(), ['high', 'open']);
    assert.ok(row.milestones.done <= row.milestones.total);
  }

  // A project in another department is refused, not filtered out silently.
  const outside = await prisma.project.findFirst({
    where: { AND: [{ departmentId: { not: null } }, { departmentId: { not: engineering.id } }] },
    select: { id: true, departmentId: true },
  });
  assert.ok(outside, 'the seed also places a project outside Engineering');
  const refused = await api.get(`/api/v1/projects/${outside.id}`).set(auth(manager));
  assert.equal(
    refused.status,
    403,
    JSON.stringify({ outside, engineering, body: refused.body }),
  );
  assert.equal(refused.body.code, 'out_of_scope');

  // HR reads it.
  const hr = await api.get(`/api/v1/projects/${outside.id}`).set(auth(await tokenFor(HR)));
  assert.equal(hr.status, 200);
  assert.equal(hr.body.project.id, outside.id);

  // The owner reads the whole portfolio through projects.read, not projects.manage.
  const owner = await api.get('/api/v1/projects').set(auth(await tokenFor(OWNER)));
  assert.equal(owner.status, 200);
  assert.ok(owner.body.rows.length > 0, 'the owner reads the portfolio');
  const ownerProject = await api
    .get(`/api/v1/projects/${owner.body.rows[0].id}`)
    .set(auth(await tokenFor(OWNER)));
  assert.equal(ownerProject.status, 200);

  // Staff hold neither projects.read nor projects.manage.
  const staff = await api.get('/api/v1/projects').set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);
});

test('project overview: milestones and risks travel with the project', async () => {
  const manager = await tokenFor(MANAGER);
  const list = await api.get('/api/v1/projects').set(auth(manager));
  const row = list.body.rows.find((project) => project.milestones.total > 0);
  assert.ok(row, 'the seed gives a project milestones');

  const res = await api.get(`/api/v1/projects/${row.id}`).set(auth(manager));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body), ['project']);

  const project = res.body.project;
  assert.equal(project.id, row.id);
  assert.equal(project.milestones.length, row.milestones.total);
  for (const milestone of project.milestones) {
    assert.deepEqual(Object.keys(milestone).sort(), ['doneAt', 'due', 'id', 'status', 'title']);
    assert.ok(['open', 'done'].includes(milestone.status));
  }
  for (const risk of project.risks) {
    assert.deepEqual(Object.keys(risk).sort(), ['id', 'mitigation', 'severity', 'status', 'title']);
    assert.ok(['low', 'medium', 'high'].includes(risk.severity));
    assert.ok(['open', 'mitigated', 'accepted'].includes(risk.status));
  }
  assert.equal(project.risks.filter((risk) => risk.status === 'open').length, row.risks.open);
});

test('project writes: validated, scoped to the department and cleaned up', async () => {
  const manager = await tokenFor(MANAGER);
  const engineering = await prisma.department.findFirst({
    where: { name: 'Engineering' },
    select: { id: true },
  });
  assert.ok(engineering);
  let createdId = null;

  try {
    const staff = await api
      .post('/api/v1/projects')
      .set(auth(await tokenFor(STAFF)))
      .send({ name: 'Not allowed' });
    assert.equal(staff.status, 403);

    const blank = await api.post('/api/v1/projects').set(auth(manager)).send({ name: '  ' });
    assert.equal(blank.status, 422);
    assert.equal(blank.body.code, 'invalid_name');

    const badStatus = await api
      .post('/api/v1/projects')
      .set(auth(manager))
      .send({ name: 'Contract project', status: 'shipping' });
    assert.equal(badStatus.status, 422);
    assert.equal(badStatus.body.code, 'invalid_status');

    const created = await api
      .post('/api/v1/projects')
      .set(auth(manager))
      .send({ name: 'Contract project', dueDate: '2027-03-01', leadId: 'u_ramesh' });
    assert.equal(created.status, 201);
    createdId = created.body.project.id;
    assert.equal(created.body.project.department.id, engineering.id, 'a manager creates inside their department');
    assert.equal(created.body.project.status, 'planning');
    assert.equal(created.body.project.lead.id, 'u_ramesh');

    const duplicate = await api
      .post('/api/v1/projects')
      .set(auth(manager))
      .send({ name: 'Contract project' });
    assert.equal(duplicate.status, 422);
    assert.equal(duplicate.body.code, 'name_taken');

    const empty = await api.patch(`/api/v1/projects/${createdId}`).set(auth(manager)).send({});
    assert.equal(empty.status, 422);
    assert.equal(empty.body.code, 'no_change');

    const moved = await api
      .patch(`/api/v1/projects/${createdId}`)
      .set(auth(manager))
      .send({ status: 'active' });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.project.status, 'active');

    const milestone = await api
      .post(`/api/v1/projects/${createdId}/milestones`)
      .set(auth(manager))
      .send({ title: 'First review', due: '2026-12-20' });
    assert.equal(milestone.status, 201);
    assert.equal(milestone.body.project.milestones.length, 1);
    const milestoneId = milestone.body.project.milestones[0].id;

    const done = await api
      .patch(`/api/v1/projects/${createdId}/milestones/${milestoneId}`)
      .set(auth(manager))
      .send({ status: 'done' });
    assert.equal(done.status, 200);
    assert.equal(done.body.project.milestones[0].status, 'done');
    assert.equal(typeof done.body.project.milestones[0].doneAt, 'string');

    const risk = await api
      .post(`/api/v1/projects/${createdId}/risks`)
      .set(auth(manager))
      .send({ title: 'Vendor delay', severity: 'high' });
    assert.equal(risk.status, 201);
    assert.equal(risk.body.project.risks[0].severity, 'high');
    const riskId = risk.body.project.risks[0].id;

    const badSeverity = await api
      .patch(`/api/v1/projects/${createdId}/risks/${riskId}`)
      .set(auth(manager))
      .send({ severity: 'extreme' });
    assert.equal(badSeverity.status, 422);
    assert.equal(badSeverity.body.code, 'invalid_severity');

    const mitigated = await api
      .patch(`/api/v1/projects/${createdId}/risks/${riskId}`)
      .set(auth(manager))
      .send({ status: 'mitigated', mitigation: 'Second vendor approved.' });
    assert.equal(mitigated.status, 200);
    assert.equal(mitigated.body.project.risks[0].status, 'mitigated');
    assert.equal(mitigated.body.project.risks[0].mitigation, 'Second vendor approved.');

    // The portfolio row counts the record's real children.
    const portfolio = await api.get('/api/v1/projects').set(auth(manager));
    const row = portfolio.body.rows.find((project) => project.id === createdId);
    assert.deepEqual(row.milestones, { total: 1, done: 1 });
    assert.deepEqual(row.risks, { open: 0, high: 0 });
  } finally {
    if (createdId) {
      await prisma.project.delete({ where: { id: createdId } });
    }
    await prisma.auditLog.deleteMany({ where: { entity: 'project' } });
  }
});
