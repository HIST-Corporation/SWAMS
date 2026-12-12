// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initI18n } from '@swams/i18n';
import { SetupLinkDialog } from './SetupLinkDialog.jsx';

initI18n({ lng: 'en' });

const LINK = 'https://app.example.com/reset-password?token=abc123';

let writeText;
beforeEach(() => {
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});

describe('SetupLinkDialog', () => {
  it('shows the one-time link and says it works once', () => {
    render(<SetupLinkDialog url={LINK} onClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: /password setup link/i })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /password setup link/i })).toHaveValue(LINK);
    expect(screen.getByText(/works once/i)).toBeInTheDocument();
  });

  it('says the link was emailed when the provider accepted it', () => {
    render(<SetupLinkDialog url={LINK} email="new@example.com" emailStatus="sent" onClose={vi.fn()} />);
    expect(screen.getByText(/emailed this link to new@example.com/i)).toBeInTheDocument();
  });

  it('says the link is on its way when the send continues after the reply', () => {
    render(<SetupLinkDialog url={LINK} email="new@example.com" emailStatus="queued" onClose={vi.fn()} />);
    expect(screen.getByText(/sending this link to new@example.com/i)).toBeInTheDocument();
  });

  it('asks HR to pass the link on when the email did not go out', () => {
    render(<SetupLinkDialog url={LINK} email="new@example.com" emailStatus="failed" onClose={vi.fn()} />);
    expect(screen.getByText(/give this link to the employee/i)).toBeInTheDocument();
  });

  it('copies the link and confirms the copy', async () => {
    // A plain click, because userEvent.setup replaces navigator.clipboard with
    // its own stub and this test checks the call on ours.
    render(<SetupLinkDialog url={LINK} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /copy link/i }));

    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(await screen.findByRole('button', { name: /copied/i })).toBeInTheDocument();
  });

  it('closes from Done', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SetupLinkDialog url={LINK} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: /done/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
