/**
 * Mock switch (Section 5, mock-first development).
 * Default: mocks ON when no VITE_API_URL is configured.
 * `?mock=1` always forces mocks on; `?mock=0` or `VITE_MOCK=0` forces them off.
 */
export function shouldUseMock(search = window.location.search, env = import.meta.env) {
  const params = new URLSearchParams(search);
  if (params.get('mock') === '1') return true;
  if (params.get('mock') === '0') return false;
  if (env.VITE_MOCK === '0') return false;
  if (env.VITE_MOCK === '1') return true;
  return !env.VITE_API_URL;
}

/** How often an open page re-arms the mock worker. */
export const MOCK_KEEPALIVE_MS = 5_000;

const mockWorker = () => (typeof navigator === 'undefined' ? undefined : navigator.serviceWorker);

/**
 * Ask the mock worker to claim this page again, resolving once it confirms
 * (`MOCKING_ENABLED`) — a definite answer instead of a timing guess.
 *
 * MSW keeps the pages it should mock in the worker's `activeClientIds`. The
 * browser empties that set whenever the worker restarts (a backgrounded or
 * occluded tab throttles MSW's 5 s keepalive past the browser's idle timeout),
 * and from then on every request bypasses the handlers and reaches the dev
 * server instead: `POST /auth/login` came back 502, which the login screen can
 * only report as "that email or password didn't match".
 *
 * Resolves `false` when no worker controls the page, so a real API is never
 * delayed and nothing has to wait on a mock that is not there.
 * @returns {Promise<boolean>} whether the worker is now mocking this page
 */
export function armMockWorker({ worker = mockWorker(), timeoutMs = 1_500 } = {}) {
  const controller = worker?.controller;
  if (!controller) return Promise.resolve(false);

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (armed) => {
      if (settled) return;
      settled = true;
      worker.removeEventListener?.('message', onMessage);
      clearTimeout(timer);
      resolve(armed);
    };
    function onMessage(event) {
      if (event.data?.type === 'MOCKING_ENABLED') finish(true);
    }
    timer = setTimeout(() => finish(false), timeoutMs);
    worker.addEventListener?.('message', onMessage);
    controller.postMessage('MOCK_ACTIVATE');
  });
}

/**
 * Keep this page in the worker's active set for as long as the app is open.
 * The heartbeat runs inside MSW's own 5 s cadence, so a worker that restarted
 * (or a page that was throttled while occluded) is re-armed long before anyone
 * clicks. Mock-only — never wired for a real API.
 * @returns {() => void} stops the heartbeat
 */
export function keepMockWorkerArmed({
  worker = mockWorker(),
  intervalMs = MOCK_KEEPALIVE_MS,
} = {}) {
  if (!worker) return () => {};
  const timer = setInterval(() => worker.controller?.postMessage('MOCK_ACTIVATE'), intervalMs);
  return () => clearInterval(timer);
}

/**
 * Re-arm on the way back to the foreground, since the heartbeat above is the
 * first thing the browser throttles. A window that is merely occluded keeps
 * `visibilityState: 'visible'`, so `focus` is the event that catches it — the
 * visibility change only fires when the tab itself was hidden.
 */
export function rearmMockWorkerOnVisible({
  target = document,
  worker = mockWorker(),
  focusTarget = typeof window === 'undefined' ? null : window,
} = {}) {
  if (!worker) return () => {};

  // The controller is read at re-arm time, not at setup time: the listener is
  // cheap, and a worker that attaches later still gets re-armed.
  const rearm = () => {
    if (target.visibilityState !== 'visible') return;
    worker.controller?.postMessage('MOCK_ACTIVATE');
  };

  target.addEventListener('visibilitychange', rearm);
  focusTarget?.addEventListener?.('focus', rearm);
  return () => {
    target.removeEventListener('visibilitychange', rearm);
    focusTarget?.removeEventListener?.('focus', rearm);
  };
}

/** Start the MSW browser worker (no-op outside the browser). */
export async function startMocking() {
  const { worker } = await import('./browser.js');
  await worker.start({ onUnhandledRequest: 'bypass' });
  if (typeof document !== 'undefined') {
    rearmMockWorkerOnVisible();
    keepMockWorkerArmed();
  }
  return worker;
}
