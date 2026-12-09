// @ts-check

/**
 * Payroll payment contract checks — the staff directory the Employees tab reads
 * and the two payment writes it can make.
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * These tests target the seeded, isolated test database (DATABASE_URL →
 * postgresql://swams:swams@localhost:5432/swams_test) and force NODE_ENV=test
 * before any src module loads. Every check reads, or is refused before it can
 * write, so the seed stays as it is for the other suites.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');

const api = request(buildApp());

const HR = 'sarah@swams.com';
const STAFF = 'priya@swams.com';
const PAYMENT_METHODS = ['bank_transfer', 'cheque', 'cash', 'digital_wallet'];

async function tokenFor(email) {
  const res = await api
    .post('/api/v1/auth/login')
    .send({ email, password: 'password' })
    .set('Accept', 'application/json');
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('payroll staff: HR reads every person with how they are paid', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/payroll/staff').set(auth(token));

  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.rows));
  assert.ok(res.body.rows.length > 0, 'the staff directory came back empty');

  const row = res.body.rows.find((person) => person.email === STAFF);
  assert.ok(row, 'the seeded staff member is missing from the directory');
  assert.ok(PAYMENT_METHODS.includes(row.paymentMethod));
  assert.ok('bankAccount' in row && 'compensation' in row);
});

test('payroll staff: a staff session cannot read the directory → 403', async () => {
  const token = await tokenFor(STAFF);
  const res = await api.get('/api/v1/payroll/staff').set(auth(token));

  assert.equal(res.status, 403);
});

test('payroll staff: an unknown payment method is refused before any write → 422', async () => {
  const token = await tokenFor(HR);
  const res = await api
    .patch('/api/v1/payroll/staff/u_priya')
    .set(auth(token))
    .send({ paymentMethod: 'bitcoin' });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'validation_failed');
});

test('payroll staff: a staff session cannot change payment details → 403', async () => {
  const token = await tokenFor(STAFF);
  const res = await api
    .patch('/api/v1/payroll/staff/u_priya')
    .set(auth(token))
    .send({ paymentMethod: 'cash' });

  assert.equal(res.status, 403);
});

test('payroll payslip payment: a reference is required → 422', async () => {
  const token = await tokenFor(HR);
  const res = await api
    .patch('/api/v1/payroll/payslips/ps_unknown/pay')
    .set(auth(token))
    .send({ paymentMethod: 'cash' });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'validation_failed');
});

test('payroll payslip payment: a staff session cannot mark a payslip paid → 403', async () => {
  const token = await tokenFor(STAFF);
  const res = await api
    .patch('/api/v1/payroll/payslips/ps_unknown/pay')
    .set(auth(token))
    .send({ paymentMethod: 'cash', paymentReference: 'NEFT-1' });

  assert.equal(res.status, 403);
});
