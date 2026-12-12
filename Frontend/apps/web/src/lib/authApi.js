import { ensureMockWorkerArmed } from '../mocks/index.js';
import { api } from './apiClient.js';
import { clearAccessToken, getAccessToken, setAccessToken } from './authStore.js';

/**
 * Auth endpoints consumed by the session machine (slice 2, contract row 4).
 * The access token is kept in memory via authStore; the refresh cookie is
 * httpOnly and sent automatically (withCredentials) by the refresh/logout calls.
 *
 * Sign-in and boot restore arm the mock worker first (`ensureMockWorkerArmed`).
 * Without it a page the worker dropped sends the request to the dev server
 * (502) and the login screen reports "that email or password didn't match" for
 * accounts that are fine. It returns synchronously when mocks are off, so a
 * real API is never delayed — not even by a tick.
 */

/**
 * @param {{ email: string, password: string, portal?: 'staff'|'hr' }} credentials
 * @returns {Promise<{ mfaRequired: true } | { accessToken: string, session: object }>}
 */
export async function signIn(credentials) {
  await ensureMockWorkerArmed();
  const { data } = await api.post('/auth/login', credentials);
  if (data.mfaRequired) return { mfaRequired: true };
  setAccessToken(data.accessToken);
  return data;
}

/** @param {{ code: string, portal?: 'staff'|'hr' }} challenge */
export async function verifyMfa(challenge) {
  await ensureMockWorkerArmed();
  const { data } = await api.post('/auth/mfa', challenge);
  setAccessToken(data.accessToken);
  return data;
}

/**
 * Request a password-reset link (login screen's forgot-password view,
 * contract request 16). Enumeration-safe: the server answers the same way
 * whether or not the account exists, and this never touches the session.
 * @param {{ email: string }} payload
 * @returns {Promise<{status: 'sent'}>}
 */
export async function requestPasswordReset(payload) {
  const { data } = await api.post('/auth/forgot-password', payload);
  return data;
}

/**
 * Set a password from a one-time setup or reset token. Public: the employee is
 * not signed in yet. A successful call ends every older session of the user.
 * @param {{ token: string, password: string }}
 * @returns {Promise<{status: 'reset'}>}
 */
export async function resetPassword(payload) {
  const { data } = await api.post('/auth/reset-password', payload);
  return data;
}

async function requestRefresh() {
  await ensureMockWorkerArmed();

  const token = getAccessToken();
  const { data } = await api.post('/auth/refresh', null, {
    withCredentials: true,
    // Never let the interceptor refresh on a refresh (shared-promise deadlock).
    skipAuthRefresh: true,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  // The refresh rotates the access token (kept in memory only).
  if (data?.accessToken) setAccessToken(data.accessToken);
  return data;
}

/**
 * One in-flight refresh at a time. The server rotates the refresh token and
 * treats a rotated token presented twice as reuse, which revokes the whole
 * token family — so two boot refreshes racing would sign the user out on the
 * next load. Callers share the pending promise instead.
 */
let inFlightRefresh = null;

/**
 * Restore (or extend) the session via the httpOnly cookie. Used on boot and
 * on `expiring → refreshing`. Sends the current bearer token when we have one
 * so the mock can distinguish signed-in from signed-out.
 * @returns {Promise<{ session: object }>}
 */
export function refreshSession() {
  if (!inFlightRefresh) {
    inFlightRefresh = requestRefresh().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

export async function signOut() {
  try {
    // Ending the session must not trigger another refresh either.
    await api.post('/auth/logout', null, { withCredentials: true, skipAuthRefresh: true });
  } finally {
    clearAccessToken();
  }
}
