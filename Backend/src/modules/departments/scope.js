// @ts-check
/**
 * Department scope, shared by the record routes and the read-only views.
 *
 * Scope is the session's, never a filter the client sends: HR and the owner
 * reach every department in the org; a manager reaches only the one they are
 * assigned to; everyone else is refused.
 */
import { prisma } from '../../db/prisma.js';
import { forbidden, notFound } from '../../common/errors.js';

/** Roles whose scope is the whole organization. */
export const ORG_WIDE = new Set(['hr', 'owner', 'super_admin']);

/**
 * @param {{ role: string, departmentId?: string | null }} principal
 * @param {string} departmentId
 */
export function assertDepartmentScope(principal, departmentId) {
  if (ORG_WIDE.has(principal.role)) return;
  if (principal.role === 'manager' && principal.departmentId === departmentId) return;
  throw forbidden('out_of_scope', 'This department is outside your scope.');
}

/** Department display names ("HR") become the directory keys screens print. */
export const deptKey = (name) => (name ? name.toLowerCase() : '');

/** @param {string} id @param {string} orgId */
export async function findDepartment(id, orgId) {
  const department = await prisma.department.findFirst({
    where: { id, orgId },
    select: {
      id: true,
      name: true,
      description: true,
      managerId: true,
      manager: { select: { id: true, name: true, initials: true } },
    },
  });
  if (!department) throw notFound('Department not found.');
  return department;
}
