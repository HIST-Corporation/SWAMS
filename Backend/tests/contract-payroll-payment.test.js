// @ts-check

/**
 * Payroll payment contract checks — the staff directory the Employees tab reads
 * and the two payment writes it can make.
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * These tests target the seeded, isolated test database (DATABASE_URL →
 * postgresql://swams:swams@localhost:5432/swams_test) and force NODE_ENV=test
 * before any src module loads. The payment checks write into their own org
 * (`paytest_org`) with their own HR sign-in, and delete their people and
 * payslips afterwards. Every org-scoped query in another suite reads the seeded
 * org, so these rows stay out of its sight.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

const api = request(buildApp());

const HR = 'sarah@swams.com';
const STAFF = 'priya@swams.com';
const PAYMENT_METHODS = ['bank_transfer', 'cheque', 'cash', 'digital_wallet'];

// The payment fixtures live in their own org, so the seeded org never lists them.
const OWN_ORG = { id: 'paytest_org', name: 'Pay Test Org', slug: 'paytest-contract' };
const OWN_HR = {
  id: 'paytest_hr',
  email: 'paytest-hr@paytest.local',
  name: 'Pay Test HR',
};

// Rows this file owns; `before` writes them, `after` removes them.
const OWN_PEOPLE = [
  {
    id: 'paytest_no_bank',
    email: 'paytest-no-bank@paytest.local',
    name: 'Pay Test No Bank',
    bankAccount: null,
  },
  {
    id: 'paytest_bank',
    email: 'paytest-bank@paytest.local',
    name: 'Pay Test With Bank',
    bankAccount: '1234567890',
  },
];

const OWN_PAYSLIPS = [
  {
    id: 'paytest_ps_no_bank',
    employeeId: 'paytest_no_bank',
    periodId: '2026-10',
    status: 'published',
    earnings: JSON.stringify([{ code: 'basic', amount: 72000 }]),
    deductions: JSON.stringify([{ code: 'pf_employee', amount: 7200 }]),
    employer: JSON.stringify([]),
    gross: 72000,
    deductionsAmt: 7200,
    net: 64800,
    employerContributions: 0,
  },
  {
    id: 'paytest_ps_bank',
    employeeId: 'paytest_bank',
    periodId: '2026-10',
    status: 'published',
    earnings: JSON.stringify([{ code: 'basic', amount: 145000 }]),
    deductions: JSON.stringify([{ code: 'pf_employee', amount: 14500 }]),
    employer: JSON.stringify([{ code: 'pf_employer', amount: 14500 }]),
    gross: 145000,
    deductionsAmt: 14500,
    net: 130500,
    employerContributions: 14500,
  },
];

before(async () => {
  const seedHr = await prisma.user.findFirst({
    where: { email: HR },
    select: { passwordHash: true },
  });
  assert.ok(seedHr, 'the seeded HR user is missing — run the database seed first');

  // The org row stays between runs: an org with no people is invisible to every
  // suite, and keeping it avoids re-inserting it under another suite's read.
  await prisma.org.upsert({ where: { id: OWN_ORG.id }, update: {}, create: OWN_ORG });

  await prisma.user.upsert({
    where: { id: OWN_HR.id },
    update: { orgId: OWN_ORG.id },
    create: {
      ...OWN_HR,
      orgId: OWN_ORG.id,
      // Same hash as the seeded HR, so `password` signs in.
      passwordHash: seedHr.passwordHash,
      role: 'hr',
    },
  });

  for (const person of OWN_PEOPLE) {
    await prisma.user.upsert({
      where: { id: person.id },
      update: { orgId: OWN_ORG.id, bankAccount: person.bankAccount },
      create: {
        ...person,
        orgId: OWN_ORG.id,
        // These people never sign in, so the hash is a placeholder.
        passwordHash: 'not-used',
        role: 'staff',
      },
    });
  }

  for (const payslip of OWN_PAYSLIPS) {
    await prisma.payslip.upsert({
      where: { id: payslip.id },
      update: { status: 'published', paidAt: null, paymentMethod: null, paymentReference: null },
      create: { ...payslip, orgId: OWN_ORG.id },
    });
  }
});

after(async () => {
  await prisma.payslip.deleteMany({ where: { id: { in: OWN_PAYSLIPS.map((row) => row.id) } } });
  await prisma.user.deleteMany({
    where: { id: { in: [...OWN_PEOPLE.map((row) => row.id), OWN_HR.id] } },
  });
  await prisma.$disconnect();
});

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

test('payroll staff: the payment fixtures stay out of the seeded org', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/payroll/staff').set(auth(token));

  assert.equal(res.status, 200);
  const leaked = res.body.rows.filter((person) => person.email.endsWith('@paytest.local'));
  assert.deepEqual(leaked, [], 'the seeded org lists a payment test person');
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
    .patch('/api/v1/payroll/payslips/paytest_ps_bank/pay')
    .set(auth(token))
    .send({ paymentMethod: 'cash', paymentReference: 'NEFT-1' });

  assert.equal(res.status, 403);
});

test('payroll payslip payment: missing bank account blocks payment → 422', async () => {
  const token = await tokenFor(OWN_HR.email);
  const res = await api
    .patch('/api/v1/payroll/payslips/paytest_ps_no_bank/pay')
    .set(auth(token))
    .send({ paymentMethod: 'bank_transfer', paymentReference: 'NEFT-1' });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'missing_bank_account');
  assert.ok(res.body.message);
});

test('payroll payslip payment: a published slip with a bank account can be marked paid → 200', async () => {
  const token = await tokenFor(OWN_HR.email);
  const res = await api
    .patch('/api/v1/payroll/payslips/paytest_ps_bank/pay')
    .set(auth(token))
    .send({ paymentMethod: 'bank_transfer', paymentReference: 'NEFT-1' });

  assert.equal(
    res.status,
    200,
    JSON.stringify({ status: res.body.payslip?.status, code: res.body.code }),
  );
  assert.equal(res.body.payslip.status, 'paid');
  assert.equal(res.body.payslip.paymentMethod, 'bank_transfer');
  assert.equal(res.body.payslip.paymentReference, 'NEFT-1');
  assert.ok(res.body.payslip.paidAt);
});
