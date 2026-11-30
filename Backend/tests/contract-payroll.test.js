// @ts-check

/**
 * Payroll contract checks — the sized run payload, the closed-period guard and
 * the report table (columns + rows + CSV from one row set).
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * These tests target the seeded, isolated test database (DATABASE_URL →
 * postgresql://swams:swams@localhost:5432/swams_test) and force NODE_ENV=test
 * before any src module loads. They only read.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');

const app = buildApp();
const api = request(app);

const HR = 'sarah@swams.com';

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
  const res = await api.get('/api/v1/payroll/run?periodId=pp_2026_10').set(auth(token));
  assert.equal(res.status, 200);

  const { run, history } = res.body;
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
  assert.ok(run.totals.headcount > 0, 'headcount is filled even when the totals snapshot lacks it');

  assert.equal(run.exceptions.length, 2, 'the two seeded blockers');
  for (const blocker of run.exceptions) {
    assert.deepEqual(Object.keys(blocker).sort(), ['code', 'employee', 'id', 'message']);
    assert.deepEqual(Object.keys(blocker.employee).sort(), ['id', 'initials', 'name']);
    assert.ok(blocker.employee.name.length > 0, 'the employee is resolved, never a bare id');
  }
  assert.ok(Array.isArray(history));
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
  assert.equal(res.body.type, 'register');
  assert.deepEqual(res.body.columns, ['employee', 'period', 'gross', 'deductions', 'net']);
  assert.ok(res.body.rows.length > 0, 'the seeded payslip is reported');
  for (const row of res.body.rows) {
    assert.deepEqual(Object.keys(row).sort(), [...res.body.columns].sort());
  }

  // The CSV is the same row set as the table, header included.
  const lines = res.body.csv.split('\r\n');
  assert.equal(lines[0], res.body.columns.join(','));
  assert.equal(lines.length, res.body.rows.length + 1);
  assert.equal(
    lines[1],
    res.body.columns.map((column) => String(res.body.rows[0][column])).join(','),
  );
});

test('payroll reports: unknown type → 400 invalid_type', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/payroll/reports?type=nope').set(auth(token));
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'invalid_type');
});
