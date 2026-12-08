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

/** The org's shift, created with the defaults the first time it is read. */
async function shiftFor(orgId) {
  const shift = await prisma.shift.findFirst({ where: { orgId }, orderBy: { createdAt: 'asc' } });
  return shift ?? prisma.shift.create({ data: { orgId } });
}

export const workweekSchema = z.object({
  workdays: z
    .array(z.string())
    .min(1, 'Pick at least one working day.')
    .max(7)
    .refine((days) => days.every((day) => DAY_KEYS.includes(day)), 'Unknown day.'),
});

/** GET /attendance/workweek */
export const getWorkweek = asyncHandler(async (req, res) => {
  const shift = await shiftFor(req.principal.orgId);
  return res.json({ workdays: parseWorkdays(shift.workdays) });
});

/** PATCH /attendance/workweek — replaces the week; the stored order is canonical. */
export const updateWorkweek = asyncHandler(async (req, res) => {
  const shift = await shiftFor(req.principal.orgId);
  const updated = await prisma.shift.update({
    where: { id: shift.id },
    data: { workdays: serializeWorkdays(req.body.workdays) },
  });
  await audit(req, 'settings', 'workweekUpdated', { workdays: updated.workdays });
  return res.json({ workdays: parseWorkdays(updated.workdays) });
});
