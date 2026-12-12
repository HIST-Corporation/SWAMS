// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { initI18n } from '@swams/i18n';
import { AppError } from '@swams/api-client';
import { ResetPasswordPage } from './ResetPasswordPage.jsx';
import { resetPassword } from '../../../lib/authApi.js';

// Only the reset call is faked; the page flow itself stays real and no unit
// test may touch the network.
vi.mock('../../../lib/authApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  resetPassword: vi.fn(),
}));

initI18n({ lng: 'en' });

beforeEach(() => {
  resetPassword.mockReset();
});

function renderPage(path = '/reset-password?token=token-123') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/login" element={<p>Sign-in screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ResetPasswordPage', () => {
  it('asks for a new link when the URL has no token', () => {
    renderPage('/reset-password');
    expect(screen.getByRole('alert')).toHaveTextContent(/needs a setup or reset link/i);
    expect(screen.queryByLabelText(/new password/i)).toBeNull();
  });

  it('rejects a short password with the shared 8-character rule', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/new password/i), 'short');
    await user.type(screen.getByLabelText(/confirm password/i), 'short');
    await user.click(screen.getByRole('button', { name: /set password/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 8 characters/i);
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('rejects two passwords that do not match and sends nothing', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/new password/i), 'long-enough-pass');
    await user.type(screen.getByLabelText(/confirm password/i), 'different-pass');
    await user.click(screen.getByRole('button', { name: /set password/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/do not match/i);
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('sets the password with the token and offers sign-in', async () => {
    const user = userEvent.setup();
    resetPassword.mockResolvedValue({ status: 'reset' });
    renderPage();
    await user.type(screen.getByLabelText(/new password/i), 'long-enough-pass');
    await user.type(screen.getByLabelText(/confirm password/i), 'long-enough-pass');
    await user.click(screen.getByRole('button', { name: /set password/i }));

    expect(resetPassword).toHaveBeenCalledWith({
      token: 'token-123',
      password: 'long-enough-pass',
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/password set/i);
    await user.click(screen.getByRole('button', { name: /back to sign in/i }));
    expect(await screen.findByText(/sign-in screen/i)).toBeInTheDocument();
  });

  it('shows the server message when the token is spent', async () => {
    const user = userEvent.setup();
    resetPassword.mockRejectedValue(
      new AppError({
        code: 'invalid_token',
        message: 'That reset link is invalid or has expired.',
        status: 400,
      }),
    );
    renderPage();
    await user.type(screen.getByLabelText(/new password/i), 'long-enough-pass');
    await user.type(screen.getByLabelText(/confirm password/i), 'long-enough-pass');
    await user.click(screen.getByRole('button', { name: /set password/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid or has expired/i);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
