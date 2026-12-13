// @ts-check

/**
 * Payroll contract checks — the sized run payload, the closed-period guard and
 * the report table (columns + rows + CSV from one row set).
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * These tests target the seeded, isolated test database (DATABASE_URL →
 * postgresql://swams:swams@localhost:5432/swams_test) and force NODE_ENV=test
 * before any src module loads. They read, except for one step that reopens the
 * seeded blockers and puts them back, so an earlier resolve does not fail them.
 */

import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

const api = request(buildApp());

const HR = 'sarah@swams.com';
const SEEDED_RUN = 'run_2026_10';

after(async () => {
  await prisma.$disconnect();
});

/** Clear the resolve mark on the seeded blockers and return their old state. */
async function reopenBlockers() {
  const rows = await prisma.runException.findMany({
    where: { runId: SEEDED_RUN },
    select: { id: true, resolvedAt: true },
  });
  await prisma.runException.updateMany({
    where: { runId: SEEDED_RUN },
    data: { resolvedAt: null },
  });
  return rows;
}

async function restoreBlockers(rows) {
  for (const row of rows) {
    await prisma.runException.update({ where: { id: row.id }, data: { resolvedAt: row.resolvedAt } });
  }
}

async function tokenFor(email) {
  const res = await api
    .post('/api/v1/auth/login')
    .send({ email, password: 'password' })
    .set('Accept', 'application/json');
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('payroll run: the payload carries only what the workspace reads', async () => {
  const token = await tokenFor(HR);
  const saved = await reopenBlockers();

  try {
    const res = await api.get('/api/v1/payroll/run?periodId=pp_2026_10').set(auth(token));
    assert.equal(res.status, 200);

    const { run, history } = res.body;
    assert.deepEqual(Object.keys(res.body).sort(), ['history', 'run']);
    assert.deepEqual(Object.keys(run).sort(), ['exceptions', 'id', 'periodId', 'stage', 'totals']);
    assert.equal(run.periodId, 'pp_2026_10');
    assert.equal(run.stage, 'review');
    assert.deepEqual(Object.keys(run.totals).sort(), [
      'deductions',
      'employerContributions',
      'gross',
      'headcount',
      'net',
    ]);
    assert.ok(
      run.totals.headcount > 0,
      'headcount is filled even when the totals snapshot lacks it',
    );

    assert.equal(run.exceptions.length, 2, 'the two seeded blockers');
    for (const blocker of run.exceptions) {
      assert.deepEqual(Object.keys(blocker).sort(), ['code', 'employee', 'id', 'message']);
      assert.deepEqual(Object.keys(blocker.employee).sort(), ['id', 'initials', 'name']);
      assert.ok(blocker.employee.name.length > 0, 'the employee is resolved, never a bare id');
    }
    assert.ok(Array.isArray(history));
  } finally {
    await restoreBlockers(saved);
  }
});

test('payroll run: a closed period refuses a new draft', async () => {
  const token = await tokenFor(HR);
  const res = await api
    .post('/api/v1/payroll/run')
    .set(auth(token))
    .send({ periodId: 'pp_2026_08' });
  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'period_closed');
});

test('payroll reports: ?type= returns the columns, rows and CSV the table reads', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/payroll/reports?type=register').set(auth(token));
  assert.equal(res.status, 200);

  const { type, columns, rows, csv } = res.body;
  assert.equal(type, 'register');
  assert.deepEqual(columns, ['employee', 'period', 'gross', 'deductions', 'net']);
  assert.ok(rows.length > 0, 'the seeded payslip is reported');
  for (const row of rows) assert.deepEqual(Object.keys(row).sort(), [...columns].sort());

  // The CSV is the same row set as the table, header included.
  const lines = csv.split('\r\n');
  assert.equal(lines[0], columns.join(','));
  assert.equal(lines.length, rows.length + 1);
  assert.equal(lines[1], columns.map((column) => String(rows[0][column])).join(','));
});

test('payroll reports: unknown type → 400 invalid_type', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/payroll/reports?type=nope').set(auth(token));
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'invalid_type');
});
