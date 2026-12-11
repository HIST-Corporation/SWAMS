// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@swams/ui';
import { can } from '@swams/permissions';
import { NAV_ITEMS } from './nav.config.js';
import { initI18n } from '@swams/i18n';
import { setupServer } from 'msw/node';
import { setAuth } from '../features/auth/mocks/authState.js';
import { reportHandlers } from '../features/reports/mocks/handlers.js';
import { auditHandlers } from '../features/audit/mocks/handlers.js';
import { peopleHandlers } from '../features/people/mocks/handlers.js';
import { recruitmentHandlers } from '../features/recruitment/mocks/handlers.js';
import { authHandlers } from '../features/auth/mocks/handlers.js';

const state = vi.hoisted(() => ({
  principal: null,
  // The session's features. A guard then denies on the role alone, never on a
  // missing feature, so a denied page has no reason to read data.
  entitlements: ['attendance', 'leave', 'tasks', 'calendar'],
}));
const i18n = initI18n({ lng: 'en' });

// The open pages call their endpoints, which the MSW mocks serve, so each page
// shows its data instead of an error state. The mocks need a bearer token.
const server = setupServer(
  ...reportHandlers,
  ...auditHandlers,
  ...peopleHandlers,
  ...recruitmentHandlers,
  ...authHandlers,
);

// A page that calls an endpoint with no mock finds it here. Each test checks
// the list is empty, so a missing mock fails the test instead of only warning.
const unmocked = [];
beforeAll(() => {
  setAuth({ token: 'mock_token', sessionKey: 'hr' });
  server.listen({
    onUnhandledFrame: ({ frame, defaults }) => {
      const { request } = frame.data;
      unmocked.push(`${request.method} ${new URL(request.url).pathname}`);
      defaults.error();
    },
  });
});
afterEach(() => {
  const calls = unmocked.splice(0);
  expect(calls, 'every endpoint a page calls has a mock').toEqual([]);
});
afterAll(() => server.close());

// Guard tests judge permission only. The sign-in gate has its own tests, and
// `/setup` mounts it, so render through it.
vi.mock('./RequireAuth.jsx', () => ({ RequireAuth: ({ children }) => children }));

vi.mock('../hooks/useSession.js', () => ({
  useSession: () => ({
    isLoading: false,
    error: null,
    principal: state.principal,
    entitlements: state.entitlements,
    session: state.principal ? { principal: state.principal } : null,
  }),
}));

// Load the real route tree, so the test reads the guards its pages are wrapped in.
// It holds two entries for `/`: the redirect and the shell layout.
const { routes } = await import('../routes/index.jsx');

// Every lazy page in the tree, with the guard its route wraps it in.
const PAGES = [];
async function collectPages(list, parent = '') {
  for (const route of list) {
    const path = !route.path
      ? parent
      : route.path.startsWith('/')
        ? route.path
        : `${parent.replace(/\/$/, '')}/${route.path}`;
    if (route.lazy) {
      const { Component } = await route.lazy();
      PAGES.push({ path, route, item: Component?.guard });
    }
    if (route.children) await collectPages(route.children, path);
  }
}
await collectPages(routes);

const pageFor = (path) => {
  const page = PAGES.find((entry) => entry.path === path);
  if (!page) throw new Error(`no route for ${path}`);
  return page.route;
};

const COPY = {
  '/audit': /Audit log/,
  '/reports': /Reports/,
  '/people': /Employee directory/,
  '/recruitment': /Recruitment & hiring/,
};

const ROLES = ['owner', 'manager', 'team_lead', 'hr', 'staff'];

// The roles each page opens for, read from the permission bundles, so the
// table cannot drift from `@swams/permissions`. Everyone not listed is denied.
const ALLOWED = Object.fromEntries(
  Object.keys(COPY).map((path) => {
    const item = NAV_ITEMS.find((entry) => entry.path === path);
    return [path, ROLES.filter((role) => can({ id: `u_${role}`, role }, item.requires.permission))];
  }),
);

// The auth mock's fixture for each role. The people and recruitment handlers
// read the principal from that mock, not from `useSession`, so an open page
// must run on the same session its role would have.
const SESSION_KEYS = {
  owner: 'ceo',
  manager: 'manager',
  team_lead: 'teamLead',
  hr: 'hr',
  staff: 'staff',
};

function signedInAs(role) {
  state.principal = { id: `u_${role}`, role };
  setAuth({ sessionKey: SESSION_KEYS[role] });
}

// The mock serves these names in its attendance report, and the count of rows.
const ATTENDANCE_ROWS = ['Sita Shrestha', 'Ramesh Adhikari', 'Anita Thapa', 'Prakash Gurung', 'Sunita Rai'];
const ATTENDANCE_COUNT = ATTENDANCE_ROWS.length;

async function renderPage(path) {
  const page = pageFor(path);
  const route = page.lazy ? await page.lazy() : page;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <ToastProvider>
          <I18nextProvider i18n={i18n}>
            <route.Component />
          </I18nextProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

// A denied page shows the denial and starts no data query. A guard that renders
// the page before it denies creates the page's query at mount, so an empty
// query cache catches it at once — no wait and no request log.
async function expectDenied(path, role) {
  signedInAs(role);
  const queryClient = await renderPage(path);

  expect(
    await screen.findByText("You don't have access"),
    `${role} should be denied ${path}`,
  ).toBeInTheDocument();
  expect(queryClient.getQueryCache().getAll(), `${role} must not read ${path} data`).toEqual([]);
  cleanup();
}

describe('audit, reports, people and recruitment guards by role', () => {
  it('locks the four routes and their decisions', () => {
    expect(Object.keys(ALLOWED).sort()).toEqual(['/audit', '/people', '/recruitment', '/reports']);
    expect(ROLES).toHaveLength(5);
    for (const [path, roles] of Object.entries(ALLOWED)) {
      expect(roles, `${path} opens for at least one role`).not.toEqual([]);
    }
  });

  it('opens each page for the intended roles', () => {
    // Written out on purpose: `ALLOWED` is derived from the same bundles the
    // guard reads, so this is the one spot that catches a page wired to the
    // wrong permission.
    expect(ALLOWED).toEqual({
      '/audit': ['hr'],
      '/reports': ['owner', 'manager', 'team_lead', 'hr'],
      '/people': ['hr'],
      '/recruitment': ['hr'],
    });
  });

  it('shows the attendance totals and rows on an open /reports page', async () => {
    signedInAs('manager');
    await renderPage('/reports');

    // A report with no rows shows the empty state, not a table of figures, so
    // these checks fail if the mock returns no rows.
    expect(await screen.findByText(/^Reports$/)).toBeInTheDocument();
    expect(await screen.findByText(new RegExp(`^${ATTENDANCE_COUNT} rows · `))).toBeInTheDocument();
    expect(screen.getAllByText(/^Present$/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^[0-9]+$/).length).toBeGreaterThan(0);

    for (const employee of ATTENDANCE_ROWS) {
      expect(await screen.findByText(employee)).toBeInTheDocument();
    }
    cleanup();
  });

  beforeEach(() => {
    state.principal = null;
    setAuth({ sessionKey: 'hr' });
  });

  for (const [path, expected] of Object.entries(ALLOWED)) {
    const item = NAV_ITEMS.find((entry) => entry.path === path);
    expect(item, `${path} has a sidebar entry`).toBeTruthy();
    expect(item.requires.permission, `${path} must ask for one permission`).toBeTruthy();

    for (const role of ROLES) {
      it(`${path} is ${expected.includes(role) ? 'open' : 'denied'} for ${role}`, async () => {
        if (expected.includes(role)) {
          signedInAs(role);
          await renderPage(path);
          expect(
            await screen.findByText(COPY[path]),
            `${role} should open ${path}`,
          ).toBeInTheDocument();
          cleanup();
        } else {
          await expectDenied(path, role);
        }
      });
    }
  }
});

// The same no-read rule, for every guarded page the table above does not cover.
describe('every guarded route denies without a data call', () => {
  const cases = [];
  for (const { path, item } of PAGES.filter((entry) => entry.item)) {
    if (!item.requires?.permission) continue;
    const role = ROLES.find(
      (candidate) => !can({ id: `u_${candidate}`, role: candidate }, item.requires.permission),
    );
    if (role) cases.push({ path, role });
  }

  it('finds a denied role for most guarded routes', () => {
    expect(cases.length).toBeGreaterThan(15);
  });

  beforeEach(() => {
    state.principal = null;
    setAuth({ sessionKey: 'hr' });
  });

  for (const { path, role } of cases) {
    it(`${path} is denied for ${role} and reads nothing`, async () => {
      await expectDenied(path, role);
    });
  }
});