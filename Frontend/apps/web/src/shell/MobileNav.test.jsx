// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';
import { MobileNav } from './MobileNav.jsx';

const i18n = initI18n({ lng: 'en' });

const TABS = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: 'Gauge', path: '/dashboard', access: 'allowed' },
  {
    id: 'attendance',
    labelKey: 'nav.attendance',
    icon: 'Fingerprint',
    path: '/attendance',
    access: 'allowed',
  },
];
const GROUPS = [
  {
    id: 'work',
    labelKey: 'nav.work',
    items: [
      {
        id: 'approvals',
        labelKey: 'nav.approvals',
        icon: 'ClipboardCheck',
        path: '/approvals',
        access: 'allowed',
      },
    ],
  },
];

function renderNav() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <MobileNav tabs={TABS} groups={GROUPS} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

/** Opens the sheet and answers the stops it traps Tab between. */
async function openSheet() {
  const user = userEvent.setup();
  renderNav();
  const trigger = screen.getByRole('button', { name: i18n.t('nav:nav.menu') });
  await user.click(trigger);
  const dialog = screen.getByRole('dialog');
  const stops = [...dialog.querySelectorAll('a[href], button:not([disabled])')].filter(
    (el) => el.tabIndex !== -1,
  );
  return { trigger, dialog, stops };
}

const tabKey = (shiftKey = false) => fireEvent.keyDown(document, { key: 'Tab', shiftKey });

// The sheet portals into document.body, so each render has to be unmounted.
afterEach(cleanup);

describe('MobileNav current entry', () => {
  it('marks only the deepest entry current on a nested page', async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={['/attendance/team']}>
          <MobileNav
            tabs={TABS}
            groups={[
              {
                id: 'overview',
                labelKey: 'nav.overview',
                items: [
                  {
                    id: 'attendance-records',
                    labelKey: 'nav.attendanceRecords',
                    icon: 'Users',
                    path: '/attendance/team',
                    access: 'allowed',
                  },
                ],
              },
            ]}
          />
        </MemoryRouter>
      </I18nextProvider>,
    );

    await user.click(screen.getByRole('button', { name: i18n.t('nav:nav.menu') }));

    const current = [...document.querySelectorAll('[aria-current="page"]')];
    expect(current.map((link) => link.getAttribute('href'))).toEqual(['/attendance/team']);
  });
});

describe('MobileNav focus trap', () => {
  it('starts on Close, inside the sheet', async () => {
    const { stops } = await openSheet();
    expect(document.activeElement).toBe(stops[0]);
    expect(stops[0].getAttribute('aria-label')).toBe(i18n.t('nav:nav.close'));
  });

  it('wraps Shift+Tab from the first stop round to the last', async () => {
    const { stops } = await openSheet();

    tabKey(true);

    expect(document.activeElement).toBe(stops[stops.length - 1]);
  });

  it('wraps Tab from the last stop back to Close', async () => {
    const { stops } = await openSheet();
    stops[stops.length - 1].focus();

    tabKey();

    expect(document.activeElement).toBe(stops[0]);
  });

  it('pulls focus back when Tab starts outside the sheet', async () => {
    const { stops } = await openSheet();
    document.body.focus();

    tabKey();

    expect(document.activeElement).toBe(stops[0]);
  });

  it('closes on Escape and hands focus back to the hamburger', async () => {
    const { trigger } = await openSheet();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(document.querySelector('#mobile-nav')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
