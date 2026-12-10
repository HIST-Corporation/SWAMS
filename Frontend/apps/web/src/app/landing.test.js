import { describe, it, expect } from 'vitest';
import { landingPath } from './landing.js';

const owner = { principal: { id: 'u_aarav', role: 'owner' }, entitlements: ['tasks'] };
const hr = { principal: { id: 'u_sarah', role: 'hr' }, entitlements: ['tasks'] };
const manager = { principal: { id: 'u_ramesh', role: 'manager' }, entitlements: ['tasks'] };

describe('landingPath', () => {
  it('keeps the requested page when the session can open it', () => {
    expect(landingPath('/executive', owner)).toBe('/executive');
    expect(landingPath('/work/projects', manager)).toBe('/work/projects');
    // A deep link is judged by its section, and keeps its query string.
    expect(landingPath('/work/projects/proj_atlas', hr)).toBe('/work/projects/proj_atlas');
    expect(landingPath('/work/projects?status=active', hr)).toBe('/work/projects?status=active');
  });

  it('falls back to the dashboard when the session lacks the permission', () => {
    expect(landingPath('/executive', hr)).toBe('/dashboard');
    expect(landingPath('/work/projects', { principal: { id: 'u_p', role: 'staff' } })).toBe(
      '/dashboard',
    );
  });

  it('falls back to the dashboard when the org entitlement is missing', () => {
    // Manager holds tasks.read, but this org has no tasks entitlement.
    expect(landingPath('/work/tasks', { ...manager, entitlements: [] })).toBe('/dashboard');
  });

  it('leaves a path no nav entry owns to that route’s own guard', () => {
    expect(landingPath('/setup', hr)).toBe('/setup');
  });

  it('keeps the requested page before the session arrives', () => {
    expect(landingPath('/executive', null)).toBe('/executive');
  });
});
