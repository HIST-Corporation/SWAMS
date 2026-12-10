// @ts-check
/**
 * Projects module — the portfolio, and each project's milestones and risks.
 *
 * Scope is the session's, never a filter the client sends: HR and the owner see
 * every project in the org; a manager sees the projects placed in their own
 * department plus the org-wide ones. A project outside that set is refused,
 * not hidden by a query the caller could widen.
 */
import { Router } from 'express';
import { asyncHandler } from '../../common/async-handler.js';
import { prisma } from '../../db/prisma.js';
import { requirePermission } from '../../middleware/auth.js';
import { forbidden, notFound, unprocessable } from '../../common/errors.js';
import { audit } from '../../middleware/audit.js';

const router = Router();

/** Roles whose scope is the whole organization. */
const ORG_WIDE = new Set(['hr', 'owner', 'super_admin']);
const STATUSES = ['planning', 'active', 'at_risk', 'done'];
const SEVERITIES = ['low', 'medium', 'high'];
const RISK_STATUSES = ['open', 'mitigated', 'accepted'];
const MILESTONE_STATUSES = ['open', 'done'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** @param {unknown} value */
const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** The where-clause a session's project reads share. */
function visibleWhere(principal) {
  const { orgId } = principal;
  if (ORG_WIDE.has(principal.role)) return { orgId };
  return { orgId, OR: [{ departmentId: principal.departmentId ?? '' }, { departmentId: null }] };
}

/** Load one project inside the session's scope. */
async function projectFor(principal, id) {
  const project = await prisma.project.findFirst({
    where: { id, orgId: principal.orgId },
    include: {
      department: { select: { id: true, name: true } },
      lead: { select: { id: true, name: true, initials: true } },
      milestones: { orderBy: [{ position: 'asc' }, { id: 'asc' }] },
      risks: { orderBy: { id: 'asc' } },
    },
  });
  if (!project) throw notFound('Project not found.');
  if (!ORG_WIDE.has(principal.role) && project.departmentId) {
    if (project.departmentId !== principal.departmentId) {
      throw forbidden('out_of_scope', 'This project is outside your scope.');
    }
  }
  return project;
}

/** @param {any} project */
const milestoneRow = (milestone) => ({
  id: milestone.id,
  title: milestone.title,
  due: milestone.due,
  status: milestone.status,
  doneAt: milestone.doneAt?.toISOString() ?? null,
});

/** @param {any} risk */
const riskRow = (risk) => ({
  id: risk.id,
  title: risk.title,
  severity: risk.severity,
  status: risk.status,
  mitigation: risk.mitigation,
});

/** The portfolio row: the project plus what its milestones and risks add up to. */
const portfolioRow = (project) => {
  const total = project.milestones.length;
  const done = project.milestones.filter((m) => m.status === 'done').length;
  const openRisks = project.risks.filter((r) => r.status === 'open');
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    status: project.status,
    department: project.department,
    lead: project.lead,
    startDate: project.startDate,
    dueDate: project.dueDate,
    milestones: { total, done },
    risks: {
      open: openRisks.length,
      high: openRisks.filter((risk) => risk.severity === 'high').length,
    },
  };
};

/** @param {any} project */
const projectPayload = (project) => ({
  project: {
    ...portfolioRow(project),
    milestones: project.milestones.map(milestoneRow),
    risks: project.risks.map(riskRow),
  },
});

/** GET /projects — the portfolio this session may see. Read-only sessions hold `projects.read`. */
router.get(
  '/',
  requirePermission('projects.manage', 'projects.read'),
  asyncHandler(async (req, res) => {
    const projects = await prisma.project.findMany({
      where: visibleWhere(req.principal),
      include: {
        department: { select: { id: true, name: true } },
        lead: { select: { id: true, name: true, initials: true } },
        milestones: { select: { status: true } },
        risks: { select: { status: true, severity: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { name: 'asc' }],
    });
    return res.json({ rows: projects.map(portfolioRow) });
  }),
);

/** GET /projects/:id — the overview: the project, its milestones and risks. */
router.get(
  '/:id',
  requirePermission('projects.manage', 'projects.read'),
  asyncHandler(async (req, res) => {
    const project = await projectFor(req.principal, req.params.id);
    return res.json(projectPayload(project));
  }),
);

/** Validate and resolve the fields a create or an edit may carry. */
async function projectFields(principal, body, { creating }) {
  const data = {};

  if (creating || 'name' in body) {
    const name = text(body.name);
    if (name.length < 1 || name.length > 80) {
      throw unprocessable('invalid_name', 'A project name is 1–80 characters.');
    }
    data.name = name;
  }
  if ('description' in body) {
    if (body.description !== null && typeof body.description !== 'string') {
      throw unprocessable('invalid_description', 'A description is text.');
    }
    data.description = text(body.description).slice(0, 500);
  }
  if ('status' in body) {
    if (!STATUSES.includes(body.status)) {
      throw unprocessable('invalid_status', 'Status must be planning, active, at_risk or done.');
    }
    data.status = body.status;
  }
  for (const key of ['startDate', 'dueDate']) {
    if (key in body) {
      if (body[key] !== null && !DATE_RE.test(String(body[key]))) {
        throw unprocessable('invalid_date', 'Dates are calendar dates (YYYY-MM-DD).');
      }
      data[key] = body[key];
    }
  }
  if ('leadId' in body) {
    if (body.leadId === null) {
      data.leadId = null;
    } else {
      const lead = await prisma.user.findFirst({
        where: { id: String(body.leadId), orgId: principal.orgId, active: true },
        select: { id: true },
      });
      if (!lead) throw unprocessable('invalid_lead', 'The lead must be an active member of the org.');
      data.leadId = lead.id;
    }
  }
  if ('departmentId' in body) {
    if (body.departmentId === null) {
      data.departmentId = null;
    } else if (!ORG_WIDE.has(principal.role) && body.departmentId !== principal.departmentId) {
      throw unprocessable('invalid_department', 'You can only place work in your own department.');
    } else {
      const department = await prisma.department.findFirst({
        where: { id: String(body.departmentId), orgId: principal.orgId },
        select: { id: true },
      });
      if (!department) throw unprocessable('invalid_department', 'That department does not exist.');
      data.departmentId = department.id;
    }
  }

  return data;
}

/** POST /projects — a manager's project lands in their own department. */
router.post(
  '/',
  requirePermission('projects.manage'),
  asyncHandler(async (req, res) => {
    const { principal } = req;
    const body = req.body ?? {};
    const data = await projectFields(principal, body, { creating: true });
    data.status = data.status ?? 'planning';
    if (!('departmentId' in data) && !ORG_WIDE.has(principal.role)) {
      data.departmentId = principal.departmentId ?? null;
    }
    const clash = await prisma.project.findFirst({
      where: { orgId: principal.orgId, name: { equals: data.name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (clash) throw unprocessable('name_taken', 'Another project already has this name.');

    const created = await prisma.project.create({
      data: { orgId: principal.orgId, ...data },
      include: {
        department: { select: { id: true, name: true } },
        lead: { select: { id: true, name: true, initials: true } },
        milestones: { orderBy: [{ position: 'asc' }, { id: 'asc' }] },
        risks: { orderBy: { id: 'asc' } },
      },
    });
    await audit(req, 'project', 'created', { projectId: created.id });
    return res.json(projectPayload(created), 201);
  }),
);

/** PATCH /projects/:id — edit the record; an empty edit changes nothing. */
router.patch(
  '/:id',
  requirePermission('projects.manage'),
  asyncHandler(async (req, res) => {
    const { principal } = req;
    const project = await projectFor(principal, req.params.id);
    const body = req.body ?? {};
    const data = await projectFields(principal, body, { creating: false });
    if (Object.keys(data).length === 0) {
      throw unprocessable('no_change', 'Nothing to update.');
    }
    if (data.name) {
      const clash = await prisma.project.findFirst({
        where: {
          orgId: principal.orgId,
          name: { equals: data.name, mode: 'insensitive' },
          id: { not: project.id },
        },
        select: { id: true },
      });
      if (clash) throw unprocessable('name_taken', 'Another project already has this name.');
    }

    const updated = await prisma.project.update({
      where: { id: project.id },
      data,
      include: {
        department: { select: { id: true, name: true } },
        lead: { select: { id: true, name: true, initials: true } },
        milestones: { orderBy: [{ position: 'asc' }, { id: 'asc' }] },
        risks: { orderBy: { id: 'asc' } },
      },
    });
    await audit(req, 'project', 'updated', { projectId: project.id, fields: Object.keys(data) });
    return res.json(projectPayload(updated));
  }),
);

/** POST /projects/:id/milestones — append one, in reading order. */
router.post(
  '/:id/milestones',
  requirePermission('projects.manage'),
  asyncHandler(async (req, res) => {
    const project = await projectFor(req.principal, req.params.id);
    const title = text(req.body?.title);
    if (title.length < 1 || title.length > 120) {
      throw unprocessable('invalid_title', 'A milestone title is 1–120 characters.');
    }
    const due = req.body?.due ?? null;
    if (due !== null && !DATE_RE.test(String(due))) {
      throw unprocessable('invalid_date', 'Dates are calendar dates (YYYY-MM-DD).');
    }
    const last = await prisma.projectMilestone.findFirst({
      where: { projectId: project.id },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    await prisma.projectMilestone.create({
      data: { projectId: project.id, title, due, position: (last?.position ?? -1) + 1 },
    });
    await audit(req, 'project', 'milestoneAdded', { projectId: project.id });
    return res.json(projectPayload(await projectFor(req.principal, project.id)), 201);
  }),
);

/** PATCH /projects/:id/milestones/:milestoneId — rename, redate or resolve. */
router.patch(
  '/:id/milestones/:milestoneId',
  requirePermission('projects.manage'),
  asyncHandler(async (req, res) => {
    const project = await projectFor(req.principal, req.params.id);
    const milestone = await prisma.projectMilestone.findFirst({
      where: { id: req.params.milestoneId, projectId: project.id },
    });
    if (!milestone) throw notFound('Milestone not found.');
    const body = req.body ?? {};
    const data = {};
    if ('title' in body) {
      const title = text(body.title);
      if (title.length < 1 || title.length > 120) {
        throw unprocessable('invalid_title', 'A milestone title is 1–120 characters.');
      }
      data.title = title;
    }
    if ('due' in body) {
      if (body.due !== null && !DATE_RE.test(String(body.due))) {
        throw unprocessable('invalid_date', 'Dates are calendar dates (YYYY-MM-DD).');
      }
      data.due = body.due;
    }
    if ('status' in body) {
      if (!MILESTONE_STATUSES.includes(body.status)) {
        throw unprocessable('invalid_status', 'A milestone is open or done.');
      }
      data.status = body.status;
      data.doneAt = body.status === 'done' ? new Date() : null;
    }
    if (Object.keys(data).length === 0) throw unprocessable('no_change', 'Nothing to update.');

    await prisma.projectMilestone.update({ where: { id: milestone.id }, data });
    return res.json(projectPayload(await projectFor(req.principal, project.id)));
  }),
);

/** POST /projects/:id/risks — record one risk. */
router.post(
  '/:id/risks',
  requirePermission('projects.manage'),
  asyncHandler(async (req, res) => {
    const project = await projectFor(req.principal, req.params.id);
    const title = text(req.body?.title);
    if (title.length < 1 || title.length > 120) {
      throw unprocessable('invalid_title', 'A risk title is 1–120 characters.');
    }
    const severity = req.body?.severity ?? 'medium';
    if (!SEVERITIES.includes(severity)) {
      throw unprocessable('invalid_severity', 'Severity must be low, medium or high.');
    }
    await prisma.projectRisk.create({
      data: {
        projectId: project.id,
        title,
        severity,
        mitigation: text(req.body?.mitigation).slice(0, 500),
      },
    });
    await audit(req, 'project', 'riskAdded', { projectId: project.id });
    return res.json(projectPayload(await projectFor(req.principal, project.id)), 201);
  }),
);

/** PATCH /projects/:id/risks/:riskId — re-grade or resolve a risk. */
router.patch(
  '/:id/risks/:riskId',
  requirePermission('projects.manage'),
  asyncHandler(async (req, res) => {
    const project = await projectFor(req.principal, req.params.id);
    const risk = await prisma.projectRisk.findFirst({
      where: { id: req.params.riskId, projectId: project.id },
    });
    if (!risk) throw notFound('Risk not found.');
    const body = req.body ?? {};
    const data = {};
    if ('title' in body) {
      const title = text(body.title);
      if (title.length < 1 || title.length > 120) {
        throw unprocessable('invalid_title', 'A risk title is 1–120 characters.');
      }
      data.title = title;
    }
    if ('severity' in body) {
      if (!SEVERITIES.includes(body.severity)) {
        throw unprocessable('invalid_severity', 'Severity must be low, medium or high.');
      }
      data.severity = body.severity;
    }
    if ('status' in body) {
      if (!RISK_STATUSES.includes(body.status)) {
        throw unprocessable('invalid_status', 'A risk is open, mitigated or accepted.');
      }
      data.status = body.status;
    }
    if ('mitigation' in body) data.mitigation = text(body.mitigation).slice(0, 500);
    if (Object.keys(data).length === 0) throw unprocessable('no_change', 'Nothing to update.');

    await prisma.projectRisk.update({ where: { id: risk.id }, data });
    return res.json(projectPayload(await projectFor(req.principal, project.id)));
  }),
);

export default router;
