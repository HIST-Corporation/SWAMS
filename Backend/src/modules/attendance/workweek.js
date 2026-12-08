// @ts-check
/**
 * The org's working week — the setting the roster reads to tell a working day
 * from a day off. Stored on the shift (one shift per org today), written only
 * by a session that holds `settings.manage`, and audited like any other policy
 * change.
 */
import { z } from 'zod';
import { asyncHandler } from '../../common/async-handler.js';
import { prisma } from '../../db/prisma.js';
import { DAY_KEYS, parseWorkdays, serializeWorkdays } from '../../common/workweek.js';
import { validate } from '../../common/validate.js';
import { audit } from '../../middleware/audit.js';

/** The org's shift row, or null before one is configured. */
function findShift(orgId) {
  return prisma.shift.findFirst({ where: { orgId }, orderBy: { createdAt: 'asc' } });
}

export const workweekSchema = z.object({
  workdays: z
    .array(z.string())
    .min(1, 'Pick at least one working day.')
    .max(7)
    .refine((days) => days.every((day) => DAY_KEYS.includes(day)), 'Unknown day.'),
});

/** GET /attendance/workweek — reading never writes; no shift yet is the default week. */
export const getWorkweek = asyncHandler(async (req, res) => {
  const shift = await findShift(req.principal.orgId);
  return res.json({ workdays: parseWorkdays(shift?.workdays) });
});

/** PATCH /attendance/workweek — replaces the week; the stored order is canonical. */
export const updateWorkweek = asyncHandler(async (req, res) => {
  const orgId = req.principal.orgId;
  const workdays = serializeWorkdays(req.body.workdays);
  const shift = await findShift(orgId);
  const updated = shift
    ? await prisma.shift.update({ where: { id: shift.id }, data: { workdays } })
    : await prisma.shift.create({ data: { orgId, workdays } });
  await audit(req, 'settings', 'workweekUpdated', { workdays: updated.workdays });
  return res.json({ workdays: parseWorkdays(updated.workdays) });
});
