// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';

vi.mock('../hooks/useSession.js', () => ({
  useSession: () => ({
    principal: { id: 'u_hr', role: 'hr' },
    user: null,
    org: null,
    entitlements: [],
    isLoading: false,
    error: null,
    refetch: () => {},
  }),
}));

import { AppCommandPalette } from './CommandPalette.jsx';
import { useUiStore } from '../stores/ui.js';

const i18n = initI18n({ lng: 'en' });

afterEach(() => {
  useUiStore.setState({ paletteOpen: false });
});

function renderScene() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <button type="button">Search</button>
        <AppCommandPalette />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('AppCommandPalette focus', () => {
  it('returns focus to the button that opened it when Escape closes it', () => {
    renderScene();
    const trigger = screen.getByRole('button', { name: 'Search' });
    trigger.focus();

    act(() => useUiStore.getState().setPaletteOpen(true));
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
