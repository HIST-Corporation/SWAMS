// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { initI18n } from '@swams/i18n';

import { WorkweekCard } from './WorkweekCard.jsx';
import { fetchWorkweek, saveWorkweek } from '../api.js';

vi.mock('../api.js', () => ({
  fetchWorkweek: vi.fn(),
  saveWorkweek: vi.fn(),
}));

const i18n = initI18n({ lng: 'en' });

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <WorkweekCard />
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('WorkweekCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchWorkweek.mockResolvedValue({ workdays: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri'] });
    saveWorkweek.mockImplementation((days) => Promise.resolve({ workdays: days }));
  });

  it("checks the days the org's week already uses", async () => {
    renderCard();

    const saturday = await screen.findByRole('checkbox', { name: 'Saturday' });
    expect(saturday).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Sunday' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Friday' })).toBeChecked();
  });

  it('saves the week the manager picks and reports the stored one', async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('checkbox', { name: 'Monday' }));
    await user.click(screen.getByRole('checkbox', { name: 'Saturday' }));
    await user.click(screen.getByRole('button', { name: 'Save week' }));

    expect(saveWorkweek.mock.calls[0][0]).toEqual(['sun', 'tue', 'wed', 'thu', 'fri', 'sat']);
    expect(await screen.findByText('Preference saved.')).toBeInTheDocument();
  });

  it('will not save an empty week', async () => {
    const user = userEvent.setup();
    fetchWorkweek.mockResolvedValue({ workdays: ['mon'] });
    renderCard();

    await user.click(await screen.findByRole('checkbox', { name: 'Monday' }));

    expect(screen.getByText('Pick at least one working day.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save week' })).toBeDisabled();
  });

  it('shows the server reason when the week is refused', async () => {
    const user = userEvent.setup();
    saveWorkweek.mockRejectedValue(new Error('Request validation failed'));
    renderCard();

    await user.click(await screen.findByRole('checkbox', { name: 'Saturday' }));
    await user.click(screen.getByRole('button', { name: 'Save week' }));

    expect(await screen.findByText('Request validation failed')).toBeInTheDocument();
  });
});
