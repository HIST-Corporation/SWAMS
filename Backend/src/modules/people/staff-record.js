// @ts-check
/**
 * Staff record requests and HR document management.
 *
 * Staff do not edit salary, bank details or documents themselves: they submit
 * a request to HR. HR (`users.manage`) approves or rejects it. Approval applies
 * the change through the same tables the payroll staff route and the people
 * document route use, so one person has one salary and one document list.
 *
 * Shapes match the people mock (`features/people/mocks/handlers.js`).
 */
import express, { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../common/async-handler.js';
import { validate } from '../../common/validate.js';
import { prisma } from '../../db/prisma.js';
import { audit } from '../../middleware/audit.js';
import { requirePermission } from '../../middleware/auth.js';
import { AppError, forbidden, notFound, unprocessable } from '../../common/errors.js';
import { nepalToday } from '../../common/time.js';

const router = Router();
const DOCUMENT_CATEGORIES = ['contract', 'identity', 'certificate', 'policy', 'other'];
const MAX_BASIC = 10000000;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

const has = (principal, permission) => principal.permissions.includes(permission);

/** One request row in the shape both HR and the employee read. */
function requestRow(row) {
  return {
    id: row.id,
    kind: row.kind,
    payload: row.payload ?? {},
    note: row.note ?? null,
    fileName: row.fileName ?? null,
    fileMime: row.fileMime ?? null,
    fileSize: row.fileSize ?? null,
    status: row.status,
    reviewNote: row.reviewNote ?? null,
    reviewedBy: row.reviewedById ?? null,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    employee: row.employee
      ? {
          id: row.employee.id,
          name: row.employee.name,
          initials: row.employee.initials,
          employeeNo: row.employee.employeeNo ?? '',
        }
      : { id: row.employeeId, name: '', initials: '', employeeNo: '' },
  };
}

const employeeSelect = { select: { id: true, name: true, initials: true, employeeNo: true } };

/** Reject a payload that does not match the request kind. */
function validatePayload(kind, payload) {
  if (kind === 'salary') {
    const basic = payload?.basic;
    if (!Number.isInteger(basic) || basic <= 0 || basic > MAX_BASIC) {
      throw unprocessable('validation_failed', 'Enter a salary that is a whole amount above zero.');
    }
    return { basic };
  }
  if (kind === 'bank_account') {
    const bankAccount = typeof payload?.bankAccount === 'string' ? payload.bankAccount.trim() : '';
    if (!bankAccount) throw unprocessable('validation_failed', 'Enter a bank account number.');
    return { bankAccount };
  }
  if (kind === 'document') {
    const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
    if (!name) throw unprocessable('validation_failed', 'Give the document a name.');
    const category = DOCUMENT_CATEGORIES.includes(payload?.category) ? payload.category : 'other';
    const expiresAt = payload?.expiresAt || null;
    if (expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) {
      throw unprocessable('validation_failed', 'Choose a valid expiry date.');
    }
    return { name, category, expiresAt };
  }
  throw unprocessable('validation_failed', 'Choose salary, bank account or document.');
}

const createSchema = z.object({
  kind: z.enum(['salary', 'bank_account', 'document']),
  payload: z.record(z.unknown()).optional().default({}),
  note: z.string().max(500).optional(),
});

/** POST /people/change-requests — a staff member asks HR for a change. */
router.post(
  '/change-requests',
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const { orgId, userId } = req.principal;
    const payload = validatePayload(req.body.kind, req.body.payload);
    const row = await prisma.staffChangeRequest.create({
      data: {
        orgId,
        employeeId: userId,
        kind: req.body.kind,
        payload,
        note: req.body.note?.trim() || null,
      },
      include: { employee: employeeSelect },
    });
    await audit(req, 'people', 'changeRequested', { requestId: row.id, kind: row.kind });
    return res.status(201).json({ request: requestRow(row) });
  }),
);

/** GET /people/change-requests — own requests, or every request for HR. */
router.get(
  '/change-requests',
  asyncHandler(async (req, res) => {
    const { orgId, userId } = req.principal;
    const scope = req.query.scope === 'org' ? 'org' : 'self';
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    if (scope === 'org' && !has(req.principal, 'users.manage')) {
      throw forbidden('not_permitted', 'This action needs users.manage.');
    }
    const rows = await prisma.staffChangeRequest.findMany({
      where: {
        orgId,
        ...(scope === 'self' ? { employeeId: userId } : {}),
        ...(status ? { status } : {}),
      },
      include: { employee: employeeSelect },
      orderBy: { createdAt: 'desc' },
    });
    return res.json({ rows: rows.map(requestRow) });
  }),
);

/** Apply an approved request with the same writes HR would make by hand. */
async function applyRequest(db, orgId, actorId, request) {
  const payload = request.payload ?? {};
  if (request.kind === 'salary') {
    const basic = payload.basic;
    const current = await db.compensation.findFirst({
      where: { orgId, employeeId: request.employeeId },
      orderBy: { effectiveFrom: 'desc' },
    });
    const reason = request.note?.trim() || 'Approved staff request';
    if (current) {
      if (current.basic !== basic) {
        await db.compensation.update({ where: { id: current.id }, data: { basic } });
        await db.salaryHistory.create({
          data: {
            orgId,
            employeeId: request.employeeId,
            from: String(current.basic),
            to: String(basic),
            reason,
            approvedBy: actorId,
          },
        });
      }
    } else {
      await db.compensation.create({
        data: {
          orgId,
          employeeId: request.employeeId,
          basic,
          payGroup: 'monthly',
          effectiveFrom: nepalToday(),
        },
      });
      await db.salaryHistory.create({
        data: {
          orgId,
          employeeId: request.employeeId,
          from: '0',
          to: String(basic),
          reason,
          approvedBy: actorId,
        },
      });
    }
  } else if (request.kind === 'bank_account') {
    await db.user.update({
      where: { id: request.employeeId },
      data: { bankAccount: payload.bankAccount },
    });
  } else if (request.kind === 'document') {
    await db.employeeDocument.create({
      data: {
        orgId,
        userId: request.employeeId,
        name: payload.name,
        category: payload.category ?? 'other',
        uploadedAt: nepalToday(),
        expiresAt: payload.expiresAt ?? null,
        fileName: request.fileName ?? null,
        fileMime: request.fileMime ?? null,
        fileSize: request.fileSize ?? null,
        fileData: request.fileData ?? null,
      },
    });
  }
}

const decisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().max(500).optional(),
});

/** POST /people/change-requests/:id/decision — HR approves or rejects. */
router.post(
  '/change-requests/:id/decision',
  requirePermission('users.manage'),
  validate(decisionSchema),
  asyncHandler(async (req, res) => {
    const { orgId, userId } = req.principal;
    const row = await prisma.$transaction(async (tx) => {
      // Lock the request so two decisions on the same request cannot both apply.
      const [locked] = await tx.$queryRaw`
        SELECT id FROM "staff_change_requests"
        WHERE id = ${req.params.id} AND "orgId" = ${orgId}
        FOR UPDATE`;
      if (!locked) throw notFound('That request no longer exists.');
      const existing = await tx.staffChangeRequest.findUnique({ where: { id: locked.id } });
      if (existing.status !== 'pending') {
        throw unprocessable('conflict', 'That request has already been decided.');
      }
      if (req.body.decision === 'approve') {
        await applyRequest(tx, orgId, userId, existing);
      }
      return tx.staffChangeRequest.update({
        where: { id: existing.id },
        data: {
          status: req.body.decision === 'approve' ? 'approved' : 'rejected',
          reviewNote: req.body.note?.trim() || null,
          reviewedById: userId,
          reviewedAt: new Date(),
        },
        include: { employee: employeeSelect },
      });
    });
    await audit(req, 'people', req.body.decision === 'approve' ? 'changeApproved' : 'changeRejected', {
      requestId: row.id,
      employeeId: row.employeeId,
      kind: row.kind,
    });
    return res.json({ request: requestRow(row) });
  }),
);

/** Send stored file bytes as an attachment with a safe download name. */
function sendStoredFile(res, row) {
  const name = row.fileName || 'document';
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  res.setHeader('Content-Type', row.fileMime || 'application/octet-stream');
  res.setHeader('Content-Length', String(row.fileData.length));
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  );
  res.setHeader('Cache-Control', 'no-store');
  return res.send(row.fileData);
}

/** Read the file name header (`X-File-Name`, URI-encoded) as a safe base name. */
function headerFileName(req) {
  const raw = req.headers['x-file-name'];
  if (typeof raw !== 'string' || !raw.trim()) return '';
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  return decoded.split(/[\\/]/).pop().trim().slice(0, 200);
}

/** Validate the headers and raw body of an uploaded file (up to 5 MB). */
function readUpload(req) {
  const fileName = headerFileName(req);
  if (!fileName) throw unprocessable('file_name_required', 'Choose a file to attach.');
  const mime = String(req.headers['x-file-type'] || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (!FILE_TYPES.has(mime)) {
    throw unprocessable('invalid_file_type', 'Choose a PDF, image or document file.');
  }
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (bytes.length === 0) throw unprocessable('file_required', 'Choose a file to attach.');
  if (bytes.length > MAX_FILE_BYTES) {
    throw new AppError('file_too_large', 'The file is too large. Use a file up to 5 MB.', {
      httpStatus: 413,
    });
  }
  return { fileName, mime, bytes };
}

const uploadBody = express.raw({ type: () => true, limit: MAX_FILE_BYTES });

/**
 * PUT /people/change-requests/:id/file — the owner attaches raw file bytes to
 * a pending document request. The mime type travels in `X-File-Type`, the
 * name in `X-File-Name`; the body is the file itself (up to 5 MB).
 */
router.put(
  '/change-requests/:id/file',
  uploadBody,
  asyncHandler(async (req, res) => {
    const { orgId, userId } = req.principal;
    const existing = await prisma.staffChangeRequest.findFirst({
      where: { id: req.params.id, orgId },
    });
    if (!existing || existing.employeeId !== userId) {
      throw notFound('That request no longer exists.');
    }
    if (existing.kind !== 'document') {
      throw unprocessable('invalid_kind', 'Files can only be attached to document requests.');
    }
    if (existing.status !== 'pending') {
      throw unprocessable('conflict', 'That request has already been decided.');
    }
    const { fileName, mime, bytes } = readUpload(req);
    const row = await prisma.staffChangeRequest.update({
      where: { id: existing.id },
      data: {
        fileName,
        fileMime: mime,
        fileSize: bytes.length,
        fileData: bytes,
      },
      include: { employee: employeeSelect },
    });
    await audit(req, 'people', 'documentAttached', { requestId: row.id });
    return res.json({ request: requestRow(row) });
  }),
);

/** GET /people/change-requests/:id/file — the owner or HR downloads the file. */
router.get(
  '/change-requests/:id/file',
  asyncHandler(async (req, res) => {
    const { orgId, userId } = req.principal;
    const row = await prisma.staffChangeRequest.findFirst({
      where: { id: req.params.id, orgId },
    });
    if (!row) throw notFound('That request no longer exists.');
    if (row.employeeId !== userId && !has(req.principal, 'users.manage')) {
      throw forbidden('not_permitted', 'This action needs users.manage.');
    }
    if (!row.fileData) throw notFound('That request has no attached file.');
    return sendStoredFile(res, row);
  }),
);

/** GET /people/me/record — the signed-in employee's own record and requests. */
router.get(
  '/me/record',
  asyncHandler(async (req, res) => {
    const { orgId, userId } = req.principal;
    const user = await prisma.user.findFirst({
      where: { id: userId, orgId },
      select: {
        id: true,
        name: true,
        initials: true,
        email: true,
        employeeNo: true,
        jobTitle: true,
        joinDate: true,
        bankAccount: true,
        paymentMethod: true,
      },
    });
    const [compensation, documents, requests] = await Promise.all([
      prisma.compensation.findFirst({
        where: { orgId, employeeId: userId },
        orderBy: { effectiveFrom: 'desc' },
        select: { basic: true, effectiveFrom: true },
      }),
      prisma.employeeDocument.findMany({
        where: { orgId, userId },
        orderBy: [{ uploadedAt: 'desc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          category: true,
          uploadedAt: true,
          expiresAt: true,
          fileName: true,
          fileMime: true,
          fileSize: true,
        },
      }),
      prisma.staffChangeRequest.findMany({
        where: { orgId, employeeId: userId },
        include: { employee: employeeSelect },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return res.json({
      person: user,
      compensation: compensation ?? null,
      documents,
      requests: requests.map(requestRow),
    });
  }),
);

/**
 * Document metadata edit (HR). An attached file stays untouched; only the
 * descriptive fields change.
 */
router.patch(
  '/:id/documents/:documentId',
  requirePermission('users.manage'),
  asyncHandler(async (req, res) => {
    const { orgId } = req.principal;
    const existing = await prisma.employeeDocument.findFirst({
      where: { id: req.params.documentId, userId: req.params.id, orgId },
    });
    if (!existing) throw notFound('That document no longer exists.');
    const body = req.body ?? {};
    const data = {};
    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || !body.name.trim()) {
        throw unprocessable('name_required', 'Give the document a name.');
      }
      data.name = body.name.trim();
    }
    if (body.category !== undefined) {
      if (!DOCUMENT_CATEGORIES.includes(body.category)) {
        throw unprocessable('invalid_category', 'Choose a document category.');
      }
      data.category = body.category;
    }
    if (body.expiresAt !== undefined) {
      if (body.expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(body.expiresAt)) {
        throw unprocessable('invalid_expires_at', 'Choose a valid expiry date.');
      }
      data.expiresAt = body.expiresAt || null;
    }
    const document = await prisma.employeeDocument.update({
      where: { id: existing.id },
      data,
      select: { id: true, name: true, category: true, uploadedAt: true, expiresAt: true },
    });
    await audit(req, 'people', 'documentUpdated', { employeeId: req.params.id, documentId: existing.id });
    return res.json({ document });
  }),
);

/**
 * PUT /people/:id/documents/:documentId/file — HR attaches or replaces the
 * file on an employee document, using the same headers and 5 MB limit as a
 * staff request upload.
 */
router.put(
  '/:id/documents/:documentId/file',
  requirePermission('users.manage'),
  uploadBody,
  asyncHandler(async (req, res) => {
    const { orgId } = req.principal;
    const existing = await prisma.employeeDocument.findFirst({
      where: { id: req.params.documentId, userId: req.params.id, orgId },
    });
    if (!existing) throw notFound('That document no longer exists.');
    const { fileName, mime, bytes } = readUpload(req);
    const document = await prisma.employeeDocument.update({
      where: { id: existing.id },
      data: { fileName, fileMime: mime, fileSize: bytes.length, fileData: bytes },
      select: {
        id: true,
        name: true,
        category: true,
        uploadedAt: true,
        expiresAt: true,
        fileName: true,
        fileMime: true,
        fileSize: true,
      },
    });
    await audit(req, 'people', 'documentFileUpdated', {
      employeeId: req.params.id,
      documentId: existing.id,
    });
    return res.json({ document });
  }),
);

/** GET /people/:id/documents/:documentId/file — HR or the employee downloads a stored file. */
router.get(
  '/:id/documents/:documentId/file',
  asyncHandler(async (req, res) => {
    const { orgId, userId } = req.principal;
    const row = await prisma.employeeDocument.findFirst({
      where: { id: req.params.documentId, userId: req.params.id, orgId },
    });
    if (!row) throw notFound('That document no longer exists.');
    if (row.userId !== userId && !has(req.principal, 'users.manage')) {
      throw forbidden('not_permitted', 'This action needs users.manage.');
    }
    if (!row.fileData) throw notFound('That document has no attached file.');
    return sendStoredFile(res, row);
  }),
);

/** DELETE /people/:id/documents/:documentId — HR removes a document record. */
router.delete(
  '/:id/documents/:documentId',
  requirePermission('users.manage'),
  asyncHandler(async (req, res) => {
    const { orgId } = req.principal;
    const existing = await prisma.employeeDocument.findFirst({
      where: { id: req.params.documentId, userId: req.params.id, orgId },
    });
    if (!existing) throw notFound('That document no longer exists.');
    await prisma.employeeDocument.delete({ where: { id: existing.id } });
    await audit(req, 'people', 'documentDeleted', { employeeId: req.params.id, documentId: existing.id });
    return res.json({ deleted: true });
  }),
);

export default router;
