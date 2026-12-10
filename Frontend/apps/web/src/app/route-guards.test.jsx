// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@swams/ui';
import { NAV_ITEMS } from './nav.config.js';
import { initI18n } from '@swams/i18n';
import { setupServer } from 'msw/node';
import { setAuth } from '../features/auth/mocks/authState.js';
import { reportHandlers } from '../features/reports/mocks/handlers.js';
import { authHandlers } from '../features/auth/mocks/handlers.js';

const state = vi.hoisted(() => ({ principal: null }));
const i18n = initI18n({ lng: 'en' });

// `/reports` calls the reports endpoint, which the MSW mock serves, so the page
// shows real numbers instead of an error state. The mock needs a bearer token.
const server = setupServer(...reportHandlers, ...authHandlers);
beforeAll(() => {
  setAuth({ token: 'mock_token', sessionKey: 'hr' });
  server.listen({ onUnhandledRequest: 'bypass' });
});
afterAll(() => server.close());

vi.mock('../hooks/useSession.js', () => ({
  useSession: () => ({
    isLoading: false,
    error: null,
    principal: state.principal,
    entitlements: [],
    session: state.principal ? { principal: state.principal } : null,
  }),
}));

// Load the real route tree, so the test reads the guards its pages are wrapped in.
// It holds two entries for `/`: the redirect and the shell layout.
const { routes } = await import('../routes/index.jsx');
const pageFor = (path) => {
  const bare = path.replace(/^\//, '');
  const route = routes
    .filter((candidate) => Array.isArray(candidate.children))
    .flatMap((candidate) => candidate.children)
    .find((child) => child.path === bare);
  if (!route) throw new Error(`no route for ${path}`);
  return route;
};

const COPY = {
  '/audit': /Audit log/,
  '/reports': /Reports/,
  '/people': /Employee directory/,
  '/recruitment': /Recruitment & hiring/,
};

// The guard for each page. Everyone not listed is denied. The reports page
// is open to four roles, and its page check reads the heading while its module
// loads, so the manager case needs no special rule of its own.
const DECISIONS = {
  '/audit': ['hr'],
  '/reports': ['owner', 'manager', 'team_lead', 'hr'],
  '/people': ['hr'],
  '/recruitment': ['hr'],
};

const ROLES = ['owner', 'manager', 'team_lead', 'hr', 'staff'];

// The mock serves these names in its attendance report, and the count of rows.
const ATTENDANCE_ROWS = ['Sita Shrestha', 'Ramesh Adhikari', 'Anita Thapa', 'Prakash Gurung', 'Sunita Rai'];
const ATTENDANCE_COUNT = ATTENDANCE_ROWS.length;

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

    expect(await screen.findByRole('heading', { name: 'Reports' })).toBeInTheDocument();
    // A report with no rows shows the empty state, not a table of figures, so
    // these checks fail if the mock returns no rows.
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
          if (path === '/reports') {
            // The page heading is what the guard shows; its report module
            // fills in from the mock a moment later.
            expect(
              await screen.findByRole('heading', { name: 'Reports' }),
              `${role} should open ${path}`,
            ).toBeInTheDocument();
          } else {
            expect(
              await screen.findByText(COPY[path]),
              `${role} should open ${path}`,
            ).toBeInTheDocument();
          }
        } else {
          expect(
            await screen.findByText("You don't have access"),
            `${role} should be denied ${path}`,
          ).toBeInTheDocument();
        }
        cleanup();
      });
    }
  }
});