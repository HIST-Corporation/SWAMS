/**
 * Mock switch (Section 5).
 *
 * The real API in `Backend/` is the default target: `/api/v1` is same-origin and
 * the Vite dev server proxies it to `localhost:4000`, so nothing has to be set
 * for the app to talk to the backend. Mocks are an explicit opt-in:
 *
 *  - `?mock=1` (development) or `VITE_MOCK=1` (a build) turns them on.
 *  - `?mock=0` / `VITE_MOCK=0` turns them off, for a machine whose `.env` says 1.
 *
 * A production build never answers a query string: the mock layer is only part
 * of the bundle when `VITE_MOCK=1` was set at build time (a demo deployment), so
 * `?mock=1` on a normal build must not try to load a chunk that was not built.
 */
export function shouldUseMock(
  search = typeof window === 'undefined' ? '' : window.location.search,
  env = import.meta.env,
) {
  if (env.PROD) return env.VITE_MOCK === '1';

  const params = new URLSearchParams(search);
  if (params.get('mock') === '0') return false;
  if (env.VITE_MOCK === '0') return false;
  return params.get('mock') === '1' || env.VITE_MOCK === '1';
}

/**
 * Whether this page load answers from the mock fixtures. Read once: the app
 * rewrites its query string (filter and tab params) after boot, and a later
 * `shouldUseMock()` would no longer see `?mock=1` while the worker still serves
 * mock data. Labels that name sample data read this, not the live answer.
 */
export const mockBacked = shouldUseMock();

/** How often an open page re-arms the mock worker. */
export const MOCK_KEEPALIVE_MS = 5_000;

/** How long a re-arm may take before the request goes out unarmed. */
export const MOCK_ARM_TIMEOUT_MS = 1_500;

/** How long boot may wait for a worker that is still installing. */
export const MOCK_CONTROLLER_TIMEOUT_MS = 8_000;

const mockWorker = () => (typeof navigator === 'undefined' ? undefined : navigator.serviceWorker);

/**
 * Ask the worker to claim this page and resolve once it confirms
 * (`MOCKING_ENABLED`) — a definite answer instead of a timing guess.
 *
 * The listener goes on synchronously and the timeout only starts once the
 * re-arm is actually posted, so a controller that is still installing cannot
 * cost the caller the whole arm timeout, and two overlapping calls (StrictMode
 * renders boot restore twice) cannot miss each other's confirmation.
 */
function arm(worker, controllerReady, timeoutMs) {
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
    const onMessage = (event) => {
      if (event.data?.type === 'MOCKING_ENABLED') finish(true);
    };

    worker.addEventListener?.('message', onMessage);
    controllerReady.then((controller) => {
      if (settled) return;
      if (!controller) {
        finish(false);
        return;
      }
      timer = setTimeout(() => finish(false), timeoutMs);
      controller.postMessage('MOCK_ACTIVATE');
    });
  });
}

/**
 * Resolve with the page's controller once a service worker owns the page, for
 * as long as one is still installing. A registration that exists but never
 * claims (the mock worker was unregistered, or this is an unrelated worker) is
 * given up on, not hung on. Resolves `null` when there is nothing to wait for.
 */
async function waitForController(worker, timeoutMs) {
  if (worker.controller) return worker.controller;
  let registration = null;
  try {
    registration = (await worker.getRegistration?.()) ?? null;
  } catch {
    return null;
  }
  if (!registration) return null;

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (claimed) => {
      if (settled) return;
      settled = true;
      if (typeof window !== 'undefined') window.removeEventListener('controllerchange', onChange);
      clearTimeout(timer);
      resolve(claimed ? worker.controller : null);
    };
    const onChange = () => finish(true);

    if (typeof window !== 'undefined') window.addEventListener('controllerchange', onChange);
    timer = setTimeout(() => finish(false), timeoutMs);
    // The worker may have claimed the page between the check and the listener.
    if (worker.controller) finish(true);
  });
}

/**
 * Make sure the mock is answering the next request — the one helper used both
 * at boot and before a sign-in.
 *
 * MSW keeps the pages it should mock in the worker's `activeClientIds`. The
 * browser empties that set whenever the worker restarts (a backgrounded or
 * occluded tab throttles MSW's 5 s keepalive past the browser's idle timeout),
 * and from then on every request bypasses the handlers and reaches the dev
 * server instead: `POST /auth/login` came back 502, which the login screen can
 * only report as "that email or password didn't match". On a first boot the
 * worker can also still be installing when the session machine fires its
 * restore, which would read as a hard auth failure.
 *
 * A real API never waits here: mocks off is answered synchronously, before any
 * worker or registration is looked at.
 * @returns {Promise<boolean>} whether the worker is now mocking this page
 */
export async function ensureMockWorkerArmed({
  mock = shouldUseMock(),
  worker = mockWorker(),
  armTimeoutMs = MOCK_ARM_TIMEOUT_MS,
  controllerTimeoutMs = MOCK_CONTROLLER_TIMEOUT_MS,
} = {}) {
  if (!mock || !worker) return false;
  if (typeof document === 'undefined') return false;
  return arm(worker, waitForController(worker, controllerTimeoutMs), armTimeoutMs);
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

/**
 * Start the MSW browser worker (no-op outside the browser).
 *
 * A build without `VITE_MOCK=1` has its mock module replaced by a `null` stub
 * (see `apps/web/vite.config.js`), so this can never pull MSW into a normal
 * production bundle — and says so instead of failing on `undefined`.
 */
export async function startMocking() {
  const { worker } = await import('./browser.js');
  if (!worker) throw new Error('this build has no mock layer (build with VITE_MOCK=1)');
  await worker.start({ onUnhandledFrame: 'bypass' });
  if (typeof document !== 'undefined') {
    // Boot is the first request a signed-in page makes: arm here so the restore
    // below (and anything mounted with it) meets a worker that is listening.
    await ensureMockWorkerArmed();
    rearmMockWorkerOnVisible();
    keepMockWorkerArmed();
  }
  return worker;
}
