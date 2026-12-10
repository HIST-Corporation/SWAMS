import { describe, it, expect } from 'vitest';
import { navState, pathAccess, visibleGroups, mobileTabs } from './nav-access.js';
import { NAV_ITEMS } from './nav.config.js';

const staff = { id: 'u1', role: 'staff' };
const hr = { id: 'u2', role: 'hr' };
const entitlements = ['attendance', 'leave', 'tasks'];

describe('navState', () => {
  it('shows projects now that Phase 4 has shipped the portfolio', () => {
    const projects = NAV_ITEMS.find((i) => i.id === 'projects');
    expect(navState(projects, hr, entitlements)).toBe('allowed');
  });

  it('shows projects to the owner, who reads the list without managing it', () => {
    const projects = NAV_ITEMS.find((i) => i.id === 'projects');
    expect(navState(projects, { id: 'u5', role: 'owner' }, entitlements)).toBe('allowed');
    expect(navState(projects, staff, entitlements)).toBe('hidden');
  });

  it('hides an item whose feature has not shipped (Section 8.5 release gating)', () => {
    const unshipped = { id: 'later', enabled: false, requires: {} };
    expect(navState(unshipped, hr, entitlements)).toBe('hidden');
  });

  it('shows the task board now that slice 8 has shipped it', () => {
    const tasks = NAV_ITEMS.find((i) => i.id === 'tasks');
    expect(navState(tasks, hr, entitlements)).toBe('allowed');
  });

  it('shows attendance now that slice 3 has shipped it', () => {
    const attendance = NAV_ITEMS.find((i) => i.id === 'attendance');
    expect(navState(attendance, hr, entitlements)).toBe('allowed');
  });

  it('hides attendance from a role without attendance.read', () => {
    const attendance = NAV_ITEMS.find((i) => i.id === 'attendance');
    expect(navState(attendance, { id: 'u9', role: 'nobody' }, entitlements)).toBe('hidden');
  });

  it('hides items whose permission the role lacks, shows them when granted', () => {
    const item = { enabled: true, requires: { permission: 'billing.manage' } };
    expect(navState(item, hr, entitlements)).toBe('hidden');
    expect(navState(item, { id: 'u3', role: 'owner' }, [])).toBe('allowed');
  });

  it('locks (never dead-links) items whose entitlement is missing', () => {
    const item = { enabled: true, requires: { permission: 'leave.read', entitlement: 'leave' } };
    expect(navState(item, hr, [])).toBe('locked');
    expect(navState(item, hr, ['leave'])).toBe('allowed');
  });

  it('shows the executive workspace to the owner only', () => {
    const executive = NAV_ITEMS.find((i) => i.id === 'executive');
    expect(navState(executive, { id: 'u5', role: 'owner' }, [])).toBe('allowed');
    // HR reads analytics, but not the executive workspace.
    expect(navState(executive, hr, entitlements)).toBe('hidden');
    expect(navState(executive, { id: 'u6', role: 'super_admin' }, [])).toBe('hidden');
  });

  it('shows always-on items to everyone', () => {
    const item = { enabled: true, requires: {} };
    expect(navState(item, staff, [])).toBe('allowed');
  });
});

describe('pathAccess', () => {
  it('judges a path by its own nav entry, longest path first', () => {
    expect(pathAccess('/executive', NAV_ITEMS, hr, entitlements)).toBe('hidden');
    expect(pathAccess('/executive', NAV_ITEMS, { id: 'u5', role: 'owner' }, [])).toBe('allowed');
    // /attendance/team is the manager register, not the staff /attendance page.
    expect(pathAccess('/attendance/team', NAV_ITEMS, staff, entitlements)).toBe('hidden');
    expect(pathAccess('/attendance', NAV_ITEMS, staff, entitlements)).toBe('allowed');
  });

  it('keeps query strings and deep links on the owning entry', () => {
    expect(pathAccess('/work/projects/proj_atlas', NAV_ITEMS, hr, entitlements)).toBe('allowed');
    expect(pathAccess('/work/projects?status=active', NAV_ITEMS, hr, entitlements)).toBe('allowed');
    expect(pathAccess('/work/projects/', NAV_ITEMS, hr, entitlements)).toBe('allowed');
  });

  it('reports a path no entry owns as unknown', () => {
    expect(pathAccess('/setup', NAV_ITEMS, hr, entitlements)).toBe('unknown');
  });
});

describe('visibleGroups', () => {
  it('drops hidden items and removes groups that become empty', () => {
    const groups = visibleGroups(NAV_ITEMS, hr, entitlements);
    // `reports` + `analytics` (insights) + `settings` + `audit` (admin)
    // shipped: HR holds reports.read, analytics.read, settings.manage and
    // audit.read, so both groups appear. Payroll (R3.8) adds its own
    // top-level group — HR holds payroll.view and payroll.manage.
    expect(groups.map((g) => g.id)).toEqual([
      'overview',
      'work',
      'people',
      'payroll',
      'insights',
      'admin',
    ]);
    expect(groups[0].items.map((i) => i.id)).toEqual([
      'dashboard',
      'attendance',
      'attendance-records',
    ]);
    expect(groups[3].items.map((i) => i.id)).toEqual(['payroll']);
    expect(groups[4].items.map((i) => i.id)).toEqual(['reports', 'hr-reports', 'analytics']);
    expect(groups[5].items.map((i) => i.id)).toEqual(['settings', 'audit']);
  });

  it('shows payroll to a view-only session and hides it without payroll.view', () => {
    const groups = visibleGroups(NAV_ITEMS, staff, entitlements);
    // staff holds payroll.view (self-service) — the group is present, but the
    // admin group stays hidden (no settings.manage).
    expect(groups.map((g) => g.id)).toContain('payroll');
    expect(groups.map((g) => g.id)).not.toContain('admin');
    const withoutPayroll = visibleGroups(NAV_ITEMS, { id: 'u9', role: 'nobody' }, entitlements);
    expect(withoutPayroll.map((g) => g.id)).not.toContain('payroll');
  });

  it('hides the admin group from a role without settings.manage', () => {
    const groups = visibleGroups(NAV_ITEMS, staff, entitlements);
    expect(groups.map((g) => g.id)).not.toContain('admin');
  });

  it('attaches the access state so the sidebar can render locked affordances', () => {
    const items = [
      {
        id: 'x',
        group: 'work',
        enabled: true,
        requires: { permission: 'leave.read', entitlement: 'leave' },
      },
    ];
    const groups = visibleGroups(items, hr, []);
    expect(groups[0].items[0].access).toBe('locked');
  });
});

describe('mobileTabs', () => {
  it('keeps only the four visible destinations, in order (Section 8.4)', () => {
    const tabs = mobileTabs(NAV_ITEMS, hr, entitlements);
    expect(tabs.map((t) => t.id)).toEqual(['dashboard', 'attendance', 'tasks', 'leave']);
  });
});
