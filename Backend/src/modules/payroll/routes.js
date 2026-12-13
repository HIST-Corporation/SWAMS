// @ts-check
/**
 * Payroll module — salary structures, compensation, pay runs, payslips,
 * loans, reimbursements and settings. Server-owned scope & RBAC (contract
 * request 30). Shapes mirror frontend/features/payroll/mocks/handlers.js.
 */
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../common/async-handler.js';
import { validate } from '../../common/validate.js';
import { prisma } from '../../db/prisma.js';
import { AppError, badRequest, forbidden, notFound, unprocessable } from '../../common/errors.js';
import { audit } from '../../middleware/audit.js';
import { scopeFor } from '../../middleware/scope.js';

const router = Router();

function requireOrgScope(p) {
  if (scopeFor(p) !== 'organization') throw forbidden('scope_denied', 'This session only sees its own payroll records.');
}
function requireManage(p) {
  if (!p.permissions.includes('payroll.manage')) throw forbidden('not_permitted', 'This action needs payroll.manage.');
}

const NEXT_STAGE = {
  draft: { action: 'collect', next: 'inputs' },
  inputs: { action: 'startReview', next: 'review' },
  review: { action: 'sendApproval', next: 'approval' },
  approval: { action: 'approve', next: 'finalize' },
  finalize: { action: 'publish', next: 'publish' },
};

/** Relations a run read needs: its exceptions and the latest history entries. */
const RUN_INCLUDE = {
  exceptions: true,
  history: {
    take: 8,
    orderBy: { createdAt: 'desc' },
    include: { actor: { select: { id: true, name: true, initials: true } } },
  },
};

/** Exception rows store a bare employeeId — resolve their names in one query. */
async function peopleFor(orgId, ids) {
  const people = await prisma.user.findMany({
    where: { orgId, id: { in: ids } },
    select: { id: true, name: true, initials: true },
  });
  return new Map(people.map((p) => [p.id, p]));
}

/** The run as the workspace reads it (`features/payroll/mocks` shape). */
function runRow(run, people = new Map(), headcount = 0) {
  const totals = run.totals ?? {};
  return {
    id: run.id,
    periodId: run.periodId,
    stage: run.stage,
    totals: {
      headcount: totals.headcount ?? headcount,
      gross: totals.gross ?? 0,
      deductions: totals.deductions ?? 0,
      net: totals.net ?? 0,
      employerContributions: totals.employerContributions ?? 0,
    },
    // Resolved exceptions are history, not blockers.
    exceptions: (run.exceptions ?? []).filter((ex) => !ex.resolvedAt).map((ex) => ({
      id: ex.id,
      employee: people.get(ex.employeeId) ?? { id: ex.employeeId, name: '', initials: '' },
      code: ex.code,
      message: ex.message,
    })),
  };
}

/** History rows in the mock's shape (`at`/`actor`/`note`). */
function historyRows(run) {
  return (run.history ?? []).map((entry) => ({
    id: entry.id,
    runId: entry.runId,
    stage: entry.stage,
    actor: entry.actor,
    note: entry.note,
    at: entry.createdAt,
  }));
}

/** Load one run (relations resolved) and shape it for the client. */
async function runPayload(orgId, where) {
  const run = await prisma.payrollRun.findFirst({
    where: { orgId, ...where },
    include: RUN_INCLUDE,
    orderBy: { updatedAt: 'desc' },
  });
  if (!run) return { run: null, history: [] };
  const [people, headcount] = await Promise.all([
    peopleFor(orgId, run.exceptions.map((ex) => ex.employeeId)),
    prisma.compensation.count({ where: { orgId } }),
  ]);
  return { run: runRow(run, people, headcount), history: historyRows(run) };
}

// ── Periods (both lenses: labels only, no amounts) ─────────────────
router.get('/periods', asyncHandler(async (req, res) => {
  const rows = await prisma.payPeriod.findMany({
    where: { orgId: req.principal.orgId },
    orderBy: { start: 'asc' },
  });
  return res.json({ rows });
}));

// ── The run (organization read; workspace composes from it) ────────
router.get('/run', asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
  return res.json(await runPayload(req.principal.orgId, periodId ? { periodId } : {}));
}));

// ── Start a draft run for a period (manage) ────────────────────────
const createRunSchema = z.object({ periodId: z.string().min(1) });
router.post('/run', validate(createRunSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const { orgId, userId } = req.principal;
  const period = await prisma.payPeriod.findFirst({ where: { id: req.body.periodId, orgId } });
  if (!period) throw unprocessable('invalid_period', 'Choose a pay period.');
  if (period.status === 'closed') {
    throw unprocessable('period_closed', 'That pay period is already closed.');
  }
  const existing = await prisma.payrollRun.findFirst({ where: { orgId, periodId: period.id } });
  if (existing) {
    throw new AppError('run_exists', 'A run already exists for this period.', { httpStatus: 409 });
  }
  const headcount = await prisma.compensation.count({ where: { orgId } });
  const run = await prisma.payrollRun.create({
    data: {
      orgId,
      periodId: period.id,
      stage: 'draft',
      totals: { headcount, gross: 0, deductions: 0, net: 0, employerContributions: 0 },
    },
  });
  await prisma.runHistory.create({
    data: { orgId, runId: run.id, actorId: userId, stage: 'draft', note: 'Draft created' },
  });
  await audit(req, 'payroll', 'runCreated', { runId: run.id, periodId: period.id });
  return res.status(201).json({ run: (await runPayload(orgId, { id: run.id })).run });
}));

// ── Run transition (manage; one stage per action, guarded) ─────────
const transitionSchema = z.object({
  action: z.enum(['collect', 'startReview', 'sendApproval', 'approve', 'publish']),
  note: z.string().optional(),
  confirm: z.boolean().optional(),
});
router.post('/run/transition', validate(transitionSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const { action, note, confirm } = req.body;
  const run = await prisma.payrollRun.findFirst({
    where: { orgId: req.principal.orgId },
    orderBy: { updatedAt: 'desc' },
  });
  if (!run) throw notFound('No payroll run for this org.');
  const step = NEXT_STAGE[run.stage];
  if (!step || action !== step.action) {
    throw unprocessable('invalid_transition', `Stage "${run.stage}" does not accept that action.`);
  }
  if (step.next === 'approval') {
    const open = await prisma.runException.count({ where: { runId: run.id, resolvedAt: null } });
    if (open > 0) throw unprocessable('exceptions_open', 'Resolve every exception before requesting approval.');
  }
  if (action === 'approve') {
    const s = await prisma.payrollSetting.findUnique({ where: { orgId: req.principal.orgId } });
    if (s?.requireApproval && (!note || !note.trim())) {
      throw unprocessable('note_required', 'An approval note is required by the workflow policy.');
    }
  }
  if (action === 'publish' && confirm !== true) {
    throw unprocessable('confirm_required', 'Confirm publishing before the run is locked.');
  }
  const data = { stage: step.next, updatedAt: new Date() };
  if (action === 'publish') data.periodStatus = 'published';
  await prisma.payrollRun.update({ where: { id: run.id }, data });
  await prisma.runHistory.create({
    data: { orgId: req.principal.orgId, runId: run.id, actorId: req.principal.userId, stage: step.next, note: action },
  });
  if (action === 'approve') {
    await prisma.runApproval.create({ data: { orgId: req.principal.orgId, runId: run.id, actorId: req.principal.userId, note: note ?? '' } });
  }
  await audit(req, 'payroll', 'runTransitioned', { runId: run.id, action, stage: step.next });
  return res.json({ run: (await runPayload(req.principal.orgId, { id: run.id })).run });
}));

// ── Exception resolve (manage) ─────────────────────────────────────
async function resolveException(req, res) {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const ex = await prisma.runException.findFirst({ where: { id: req.params.id, orgId: req.principal.orgId } });
  if (!ex) throw notFound('That exception no longer exists.');
  await prisma.runException.update({ where: { id: ex.id }, data: { resolvedAt: new Date() } });
  const payload = await runPayload(req.principal.orgId, { id: ex.runId });
  await audit(req, 'payroll', 'exceptionResolved', { exceptionId: ex.id });
  return res.json(payload);
}
// The workspace posts `/run/exceptions/:id`; `/resolve` is the explicit verb.
router.post('/run/exceptions/:id', asyncHandler(resolveException));
router.post('/run/exceptions/:id/resolve', asyncHandler(resolveException));

// ── Salary structures (org read; manage write) ─────────────────────
router.get('/structures', asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  const [rows, components] = await Promise.all([
    prisma.salaryStructure.findMany({ where: { orgId: req.principal.orgId }, orderBy: { createdAt: 'desc' } }),
    prisma.payrollComponent.findMany({ where: { orgId: req.principal.orgId } }),
  ]);
  return res.json({ rows, components });
}));

const structureSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  effectiveFrom: z.string().min(1),
  componentIds: z.array(z.string()).optional(),
});
router.post('/structures', validate(structureSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const { name, description, effectiveFrom, componentIds = [] } = req.body;
  const hasEarning = await prisma.payrollComponent.findFirst({
    where: { orgId: req.principal.orgId, id: { in: componentIds }, kind: 'earning' },
  });
  if (componentIds.length === 0 || !hasEarning) {
    throw unprocessable('earning_required', 'Keep at least one earning component.');
  }
  const record = await prisma.salaryStructure.create({
    data: { orgId: req.principal.orgId, name: name.trim(), description: description ?? '', effectiveFrom, componentIds, sample: true },
  });
  await audit(req, 'payroll', 'structureCreated', { structureId: record.id });
  return res.status(201).json({ record });
}));

const patchStructureSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  effectiveFrom: z.string().optional(),
  componentIds: z.array(z.string()).optional(),
});
router.patch('/structures/:id', validate(patchStructureSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const row = await prisma.salaryStructure.findFirst({ where: { id: req.params.id, orgId: req.principal.orgId } });
  if (!row) throw notFound('That structure no longer exists.');
  const { name, description, effectiveFrom, componentIds } = req.body;
  const data = {};
  if (name !== undefined) data.name = name.trim();
  if (description !== undefined) data.description = description;
  if (effectiveFrom !== undefined) data.effectiveFrom = effectiveFrom;
  if (componentIds !== undefined) {
    const hasEarning = await prisma.payrollComponent.findFirst({
      where: { orgId: req.principal.orgId, id: { in: componentIds }, kind: 'earning' },
    });
    if (componentIds.length === 0 || !hasEarning) {
      throw unprocessable('earning_required', 'Keep at least one earning component.');
    }
    data.componentIds = componentIds;
  }
  const record = await prisma.salaryStructure.update({ where: { id: req.params.id }, data });
  await audit(req, 'payroll', 'structureUpdated', { structureId: record.id });
  return res.json({ record });
}));

// ── Compensation (self always; org for organization lens) ──────────
router.get('/compensation', asyncHandler(async (req, res) => {
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'self';
  if (scope === 'org') {
    requireOrgScope(req.principal);
    const [rows, history] = await Promise.all([
      prisma.compensation.findMany({ where: { orgId: req.principal.orgId }, include: { employee: { select: { id: true, name: true, initials: true } } }, orderBy: { employeeId: 'asc' } }),
      prisma.salaryHistory.findMany({ where: { orgId: req.principal.orgId }, orderBy: { createdAt: 'desc' } }),
    ]);
    return res.json({ rows, history });
  }
  if (scope !== 'self') throw badRequest('invalid_scope', 'Scope must be "self" or "org".');
  const rows = await prisma.compensation.findMany({
    where: { orgId: req.principal.orgId, employeeId: req.principal.userId },
    include: { employee: { select: { id: true, name: true, initials: true } }, structure: true },
    orderBy: { effectiveFrom: 'desc' },
  });
  const history = await prisma.salaryHistory.findMany({ where: { orgId: req.principal.orgId, employeeId: req.principal.userId }, orderBy: { createdAt: 'desc' } });
  return res.json({ rows, history });
}));

// ── Staff directory (organization lens) — every person + how they're paid ──
router.get('/staff', asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const rows = await prisma.user.findMany({
    where: { orgId: req.principal.orgId, role: 'staff' },
    select: {
      id: true,
      name: true,
      email: true,
      initials: true,
      bankAccount: true,
      paymentMethod: true,
      employeeNo: true,
      jobTitle: true,
      active: true,
      compensations: {
        select: { id: true, basic: true, payGroup: true, structureId: true, effectiveFrom: true },
        orderBy: { effectiveFrom: 'desc' },
        take: 1,
      },
    },
    orderBy: { name: 'asc' },
  });
  return res.json({ rows: rows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    initials: u.initials,
    employeeNo: u.employeeNo,
    jobTitle: u.jobTitle,
    active: u.active,
    bankAccount: u.bankAccount ?? null,
    paymentMethod: u.paymentMethod ?? 'bank_transfer',
    compensation: u.compensations[0] ?? null,
  })) });
}));

const staffPaymentSchema = z.object({
  bankAccount: z.string().min(1).optional(),
  paymentMethod: z.enum(['bank_transfer', 'cheque', 'cash', 'digital_wallet']).optional(),
  // Basic salary in NPR: whole rupees, above zero, under the 1 crore demo ceiling.
  basic: z.number().int().positive().max(10000000).optional(),
});
router.patch('/staff/:userId', validate(staffPaymentSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const { userId } = req.params;
  const orgId = req.principal.orgId;
  const exists = await prisma.user.findFirst({ where: { id: userId, orgId } });
  if (!exists) throw notFound('That staff member does not exist.');
  const data = {};
  if (req.body.bankAccount !== undefined) data.bankAccount = req.body.bankAccount.trim() || null;
  if (req.body.paymentMethod !== undefined) data.paymentMethod = req.body.paymentMethod;
  const updated = await prisma.user.update({ where: { id: userId }, data });

  // Salary: one current assignment per person. A change is recorded as history.
  if (req.body.basic !== undefined) {
    const current = await prisma.compensation.findFirst({
      where: { orgId, employeeId: userId },
      orderBy: { effectiveFrom: 'desc' },
    });
    const basic = req.body.basic;
    if (current) {
      if (current.basic !== basic) {
        await prisma.compensation.update({ where: { id: current.id }, data: { basic } });
        await prisma.salaryHistory.create({ data: { orgId, employeeId: userId, from: String(current.basic), to: String(basic), reason: 'Edited from the payroll staff directory', approvedBy: req.principal.userId } });
      }
    } else {
      await prisma.compensation.create({ data: { orgId, employeeId: userId, basic, payGroup: 'monthly', effectiveFrom: new Date().toISOString().slice(0, 10) } });
      await prisma.salaryHistory.create({ data: { orgId, employeeId: userId, from: '0', to: String(basic), reason: 'First salary set from the payroll staff directory', approvedBy: req.principal.userId } });
    }
    await audit(req, 'payroll', 'staffSalaryUpdated', { staffId: userId, basic });
  }

  const compensation = await prisma.compensation.findFirst({
    where: { orgId, employeeId: userId },
    select: { id: true, basic: true, payGroup: true, structureId: true, effectiveFrom: true },
    orderBy: { effectiveFrom: 'desc' },
  });
  await audit(req, 'payroll', 'staffPaymentUpdated', { staffId: userId, paymentMethod: updated.paymentMethod });
  return res.json({ row: { id: updated.id, name: updated.name, bankAccount: updated.bankAccount, paymentMethod: updated.paymentMethod, compensation: compensation ?? null } });
}));

// ── Per-employee payslip payment (record how/when one person was paid) ──
const payPayslipSchema = z.object({
  paymentMethod: z.enum(['bank_transfer', 'cheque', 'cash', 'digital_wallet']),
  paymentReference: z.string().min(1),
});
router.patch('/payslips/:id/pay', validate(payPayslipSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const payslip = await prisma.payslip.findFirst({ where: { id: req.params.id, orgId: req.principal.orgId } });
  if (!payslip) throw notFound('That payslip no longer exists.');
  if (payslip.status !== 'published') throw unprocessable('not_published', 'Only published payslips can be marked as paid.');
  const employee = await prisma.user.findFirst({
    where: { id: payslip.employeeId, orgId: req.principal.orgId },
    select: { id: true, name: true, bankAccount: true },
  });
  if (!employee) throw notFound('That staff member does not exist.');
  if (!employee.bankAccount || !employee.bankAccount.trim()) {
    throw new AppError('missing_bank_account', 'The employee does not have a bank account on file.', { httpStatus: 422 });
  }
  const updated = await prisma.payslip.update({
    where: { id: req.params.id },
    data: {
      status: 'paid',
      paidAt: new Date(),
      paymentMethod: req.body.paymentMethod,
      paymentReference: req.body.paymentReference.trim(),
    },
  });
  await audit(req, 'payroll', 'payslipPaid', { payslipId: req.params.id, employeeId: payslip.employeeId, paymentMethod: updated.paymentMethod });
  return res.json({ payslip: { id: updated.id, status: updated.status, paidAt: updated.paidAt, paymentMethod: updated.paymentMethod, paymentReference: updated.paymentReference } });
}));

// ── Pay-to-bank: one bank run for every published slip in a period ──
const payToBankSchema = z.object({
  periodId: z.string().min(1),
  paymentReference: z.string().min(1),
});
router.post('/payslips/pay-to-bank', validate(payToBankSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const { periodId } = req.body;
  const reference = req.body.paymentReference.trim();
  const published = await prisma.payslip.findMany({
    where: { orgId: req.principal.orgId, periodId, status: 'published' },
    select: { id: true, employee: { select: { id: true, name: true, bankAccount: true } } },
  });
  if (published.length === 0) {
    throw unprocessable('nothing_to_pay', 'No published payslips match that period.');
  }
  // One person without an account stops the whole run: no half-paid period.
  const missing = published.filter((p) => !p.employee?.bankAccount?.trim());
  if (missing.length > 0) {
    const names = missing.map((p) => p.employee?.name ?? 'Unknown').join(', ');
    throw new AppError(
      'missing_bank_account',
      `These people have no bank account on file: ${names}.`,
      {
        httpStatus: 422,
        // The client lists these people so HR can add the accounts and pay again.
        details: { missing: missing.map((p) => ({ id: p.employee.id, name: p.employee.name })) },
      },
    );
  }
  const paidAt = new Date();
  const result = await prisma.payslip.updateMany({
    where: { orgId: req.principal.orgId, periodId, status: 'published' },
    data: { status: 'paid', paidAt, paymentMethod: 'bank_transfer', paymentReference: reference },
  });
  await audit(req, 'payroll', 'payslipsPaidToBank', { periodId, count: result.count, paymentReference: reference });
  return res.json({ count: result.count });
}));

// ── Payslips (self always; every slip for organization lens) ───────
router.get('/payslips', asyncHandler(async (req, res) => {
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'self';
  const where = scope === 'org' ? (requireOrgScope(req.principal), { orgId: req.principal.orgId })
    : scope === 'self' ? { orgId: req.principal.orgId, employeeId: req.principal.userId }
    : (() => { throw badRequest('invalid_scope', 'Scope must be "self" or "org".'); })();
  const rows = await prisma.payslip.findMany({
    where,
    include: { employee: { select: { id: true, name: true, initials: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return res.json({ rows: rows.map((p) => ({ ...p, totals: { gross: p.gross, deductions: p.deductionsAmt, net: p.net, employerContributions: p.employerContributions } })) });
}));

router.get('/payslips/:id', asyncHandler(async (req, res) => {
  const payslip = await prisma.payslip.findFirst({
    where: { id: req.params.id, orgId: req.principal.orgId },
    include: { employee: { select: { id: true, name: true, initials: true } } },
  });
  if (!payslip) throw notFound('That payslip no longer exists.');
  const isOwn = payslip.employeeId === req.principal.userId;
  if (!isOwn && scopeFor(req.principal) !== 'organization') throw forbidden('scope_denied', 'This session only sees its own payslips.');
  return res.json({ payslip: { ...payslip, totals: { gross: payslip.gross, deductions: payslip.deductionsAmt, net: payslip.net, employerContributions: payslip.employerContributions } } });
}));

// ── Loans (list scoped; request self; decide manage) ───────────────
router.get('/loans', asyncHandler(async (req, res) => {
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'self';
  if (scope === 'org') { requireOrgScope(req.principal); }
  else if (scope !== 'self') throw badRequest('invalid_scope', 'Scope must be "self" or "org".');
  const where = scope === 'org' ? { orgId: req.principal.orgId } : { orgId: req.principal.orgId, employeeId: req.principal.userId };
  const rows = await prisma.loan.findMany({ where, include: { employee: { select: { id: true, name: true, initials: true } } }, orderBy: { createdAt: 'desc' } });
  return res.json({ rows });
}));

const loanSchema = z.object({ principal: z.number().int().positive(), installment: z.number().int().positive() });
router.post('/loans', validate(loanSchema), asyncHandler(async (req, res) => {
  const { principal, installment } = req.body;
  if (installment > principal) throw badRequest('installment_exceeds_principal', 'Installment must not exceed the loan amount.');
  const record = await prisma.loan.create({ data: { orgId: req.principal.orgId, employeeId: req.principal.userId, principal, installment, outstanding: principal, status: 'active' }, include: { employee: { select: { id: true, name: true, initials: true } } } });
  await audit(req, 'payroll', 'loanRequested', { loanId: record.id });
  return res.status(201).json({ record });
}));

const decisionSchema = z.object({ decision: z.enum(['approve', 'reject']) });
router.post('/loans/:id/decision', validate(decisionSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const loan = await prisma.loan.findFirst({ where: { id: req.params.id, orgId: req.principal.orgId } });
  if (!loan) throw notFound('That loan no longer exists.');
  if (loan.status !== 'active') throw unprocessable('conflict', 'That loan has already been decided.');
  const status = req.body.decision === 'approve' ? 'active' : 'rejected';
  const updated = await prisma.loan.update({ where: { id: req.params.id }, data: { status } });
  await audit(req, 'payroll', `loan${req.body.decision === 'approve' ? 'Approved' : 'Rejected'}`, { loanId: loan.id });
  return res.json({ record: updated });
}));

// ── Reimbursements (list scoped; submit self; decide manage) ───────
router.get('/reimbursements', asyncHandler(async (req, res) => {
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'self';
  if (scope === 'org') { requireOrgScope(req.principal); }
  else if (scope !== 'self') throw badRequest('invalid_scope', 'Scope must be "self" or "org".');
  const where = scope === 'org' ? { orgId: req.principal.orgId } : { orgId: req.principal.orgId, employeeId: req.principal.userId };
  const rows = await prisma.reimbursement.findMany({ where, include: { employee: { select: { id: true, name: true, initials: true } } }, orderBy: { createdAt: 'desc' } });
  return res.json({ rows });
}));

const reimburseSchema = z.object({ category: z.string().min(1), amount: z.number().int().positive(), spentOn: z.string().min(1), note: z.string().optional() });
router.post('/reimbursements', validate(reimburseSchema), asyncHandler(async (req, res) => {
  const record = await prisma.reimbursement.create({ data: { orgId: req.principal.orgId, employeeId: req.principal.userId, category: req.body.category, amount: req.body.amount, spentOn: req.body.spentOn, note: req.body.note ?? null, status: 'pending' }, include: { employee: { select: { id: true, name: true, initials: true } } } });
  await audit(req, 'payroll', 'reimbursementSubmitted', { reimbursementId: record.id });
  return res.status(201).json({ record });
}));

router.post('/reimbursements/:id/decision', validate(decisionSchema), asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const claim = await prisma.reimbursement.findFirst({ where: { id: req.params.id, orgId: req.principal.orgId } });
  if (!claim) throw notFound('That claim no longer exists.');
  if (claim.status !== 'pending') throw unprocessable('conflict', 'That claim has already been decided.');
  const updated = await prisma.reimbursement.update({ where: { id: req.params.id }, data: { status: req.body.decision === 'approve' ? 'approved' : 'rejected' } });
  await audit(req, 'payroll', `reimbursement${req.body.decision === 'approve' ? 'Approved' : 'Rejected'}`, { reimbursementId: claim.id });
  return res.json({ record: updated });
}));

// ── Settings (org read; manage write) ──────────────────────────────
/** Settings in the workspace shape: workflow flags + one row per pay group. */
async function settingsPayload(orgId, setting) {
  const groups = await prisma.compensation.groupBy({
    by: ['payGroup'],
    where: { orgId },
    _count: { _all: true },
  });
  return {
    frequency: setting.frequency,
    payDay: setting.payDay,
    fiscalYearStart: setting.fiscalYearStart,
    currency: setting.currency,
    workflow: { requireApproval: setting.requireApproval, autoLockOnPublish: setting.autoLock },
    payGroups: groups.map((group) => ({
      id: `pg_${group.payGroup}`,
      name: group.payGroup,
      frequency: setting.frequency,
      payDay: setting.payDay,
      headcount: group._count._all,
    })),
  };
}

router.get('/settings', asyncHandler(async (req, res) => {
  requireOrgScope(req.principal);
  const { orgId } = req.principal;
  let setting = await prisma.payrollSetting.findUnique({ where: { orgId } });
  if (!setting) {
    setting = await prisma.payrollSetting.create({ data: { orgId, sample: true } });
  }
  return res.json({ settings: await settingsPayload(orgId, setting) });
}));

const settingsSchema = z.object({
  frequency: z.enum(['monthly', 'biweekly', 'weekly']).optional(),
  payDay: z.number().int().min(1).max(31).optional(),
  fiscalYearStart: z.string().optional(),
  currency: z.string().min(1).optional(),
  requireApproval: z.boolean().optional(),
  autoLock: z.boolean().optional(),
  workflow: z
    .object({ requireApproval: z.boolean().optional(), autoLockOnPublish: z.boolean().optional() })
    .optional(),
});

/** POST and PATCH save the same record; the workspace patches, the spec posted. */
async function saveSettings(req, res) {
  requireOrgScope(req.principal);
  requireManage(req.principal);
  const { orgId } = req.principal;
  const { workflow, ...flat } = req.body;
  const data = { ...flat };
  if (workflow?.requireApproval !== undefined) data.requireApproval = workflow.requireApproval;
  if (workflow?.autoLockOnPublish !== undefined) data.autoLock = workflow.autoLockOnPublish;
  const setting = await prisma.payrollSetting.upsert({
    where: { orgId },
    update: data,
    create: { orgId, ...data, sample: true },
  });
  await audit(req, 'payroll', 'settingsSaved', { orgId });
  return res.json({ settings: await settingsPayload(orgId, setting) });
}
router.post('/settings', validate(settingsSchema), asyncHandler(saveSettings));
router.patch('/settings', validate(settingsSchema), asyncHandler(saveSettings));

// ── Reports (org read) ─────────────────────────────────────────────
const REPORT_COLUMNS = {
  register: ['employee', 'period', 'gross', 'deductions', 'net'],
  deductions: ['employee', 'period', 'deductions'],
  overtime: ['employee', 'period', 'overtimeHours', 'overtimePay'],
  loans: ['employee', 'principal', 'outstanding', 'nextDue', 'status'],
  reimbursements: ['employee', 'category', 'amount', 'status'],
};

/** RFC-4180 quoting — machine keys for headers, never localized text. */
function toCsv(columns, rows) {
  const escape = (value) => {
    const text = String(value ?? '');
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [columns.join(','), ...rows.map((row) => columns.map((c) => escape(row[c])).join(','))].join('\r\n');
}

/** One row set per report type, read from the table that owns the numbers. */
async function reportRows(orgId, type, periodId) {
  if (type === 'loans') {
    const loans = await prisma.loan.findMany({
      where: { orgId },
      include: { employee: { select: { name: true } } },
    });
    return loans.map((loan) => ({
      employee: loan.employee?.name ?? '',
      principal: loan.principal,
      outstanding: loan.outstanding,
      nextDue: loan.nextDue ?? '',
      status: loan.status,
    }));
  }
  if (type === 'reimbursements') {
    const claims = await prisma.reimbursement.findMany({
      where: { orgId },
      include: { employee: { select: { name: true } } },
    });
    return claims.map((claim) => ({
      employee: claim.employee?.name ?? '',
      category: claim.category,
      amount: claim.amount,
      status: claim.status,
    }));
  }
  if (type === 'register' || type === 'deductions') {
    const slips = await prisma.payslip.findMany({
      where: { orgId, ...(periodId ? { periodId } : {}) },
      include: { employee: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return slips.map((slip) =>
      type === 'deductions'
        ? { employee: slip.employee?.name ?? '', period: slip.periodId, deductions: slip.deductionsAmt }
        : {
            employee: slip.employee?.name ?? '',
            period: slip.periodId,
            gross: slip.gross,
            deductions: slip.deductionsAmt,
            net: slip.net,
          },
    );
  }
  return []; // overtime has no store yet — the table renders its empty state
}

/** The workspace asks with `?type=`; the spec's path form is served too. */
async function sendReport(req, res) {
  requireOrgScope(req.principal);
  const type = req.params.type ?? req.query.type;
  if (!Object.hasOwn(REPORT_COLUMNS, type)) throw badRequest('invalid_type', 'Unknown report type.');
  const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
  const rows = await reportRows(req.principal.orgId, type, periodId);
  const columns = REPORT_COLUMNS[type];
  return res.json({ type, periodId: periodId ?? null, columns, rows, csv: toCsv(columns, rows) });
}

router.get('/reports', asyncHandler(sendReport));
router.get('/reports/:type', asyncHandler(sendReport));

export default router;
