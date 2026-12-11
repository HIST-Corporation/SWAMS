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
// Every request any page makes, so a denied page that renders first is caught.
const requests = [];
beforeAll(() => {
  setAuth({ token: 'mock_token', sessionKey: 'hr' });
  server.listen({
    onUnhandledFrame: ({ frame, defaults }) => {
      const { request } = frame.data;
      unmocked.push(`${request.method} ${new URL(request.url).pathname}`);
      defaults.error();
    },
  });
  server.events.on('request:start', ({ request }) => {
    requests.push(`${request.method} ${new URL(request.url).pathname}`);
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

// The guard for each page. Everyone not listed is denied.
const DECISIONS = {
  '/audit': ['hr'],
  '/reports': ['owner', 'manager', 'team_lead', 'hr'],
  '/people': ['hr'],
  '/recruitment': ['hr'],
};

const ROLES = ['owner', 'manager', 'team_lead', 'hr', 'staff'];

// The endpoint each page reads, as a path prefix, so its data call is visible.
const ENDPOINTS = {
  '/audit': '/api/v1/audit',
  '/reports': '/api/v1/reports',
  '/people': '/api/v1/people',
  '/recruitment': '/api/v1/recruitment',
};

// The mock serves these names in its attendance report, and the count of rows.
const ATTENDANCE_ROWS = ['Sita Shrestha', 'Ramesh Adhikari', 'Anita Thapa', 'Prakash Gurung', 'Sunita Rai'];
const ATTENDANCE_COUNT = ATTENDANCE_ROWS.length;

// A page a broken guard rendered starts its reads just after mount. Give it
// time, so the check reads a settled request list.
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

async function renderPage(path) {
  const page = pageFor(path);
  const route = page.lazy ? await page.lazy() : page;
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <ToastProvider>
          <I18nextProvider i18n={i18n}>
            <route.Component />
          </I18nextProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('audit, reports, people and recruitment guards by role', () => {
  it('locks the four routes and their decisions', () => {
    expect(Object.keys(DECISIONS).sort()).toEqual(['/audit', '/people', '/recruitment', '/reports']);
    expect(ROLES).toHaveLength(5);
  });

  it('shows the attendance totals and rows on an open /reports page', async () => {
    state.principal = { id: 'u_manager', role: 'manager' };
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
    requests.length = 0;
  });

  for (const [path, expected] of Object.entries(DECISIONS)) {
    const item = NAV_ITEMS.find((entry) => entry.path === path);
    expect(item, `${path} has a sidebar entry`).toBeTruthy();
    expect(item.requires.permission, `${path} must ask for one permission`).toBeTruthy();

    for (const role of ROLES) {
      it(`${path} is ${expected.includes(role) ? 'open' : 'denied'} for ${role}`, async () => {
        state.principal = { id: `u_${role}`, role };
        await renderPage(path);

        if (expected.includes(role)) {
          expect(
            await screen.findByText(COPY[path]),
            `${role} should open ${path}`,
          ).toBeInTheDocument();

        } else {
          expect(
            await screen.findByText("You don't have access"),
            `${role} should be denied ${path}`,
          ).toBeInTheDocument();
          // A guard that renders the page before it denies would call the
          // endpoint. Let the page start any work, then check nothing was read.
          await settle();
          const calls = requests.filter((call) => call.startsWith(`GET ${ENDPOINTS[path]}`));
          expect(calls, `${role} must not read ${path} data`).toEqual([]);
        }
        cleanup();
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
    requests.length = 0;
  });

  for (const { path, role } of cases) {
    it(`${path} is denied for ${role} and reads nothing`, async () => {
      state.principal = { id: `u_${role}`, role };
      await renderPage(path);

      expect(
        await screen.findByText("You don't have access"),
        `${role} should be denied ${path}`,
      ).toBeInTheDocument();
      // A guard that renders the page before it denies would call an endpoint.
      await settle();
      expect(requests, `${path} must read no data for ${role}`).toEqual([]);
      cleanup();
    });
  }
});