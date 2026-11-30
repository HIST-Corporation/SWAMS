// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  ensureMockWorkerArmed,
  keepMockWorkerArmed,
  rearmMockWorkerOnVisible,
  shouldUseMock,
} from './index.js';

describe('shouldUseMock', () => {
  const dev = {};

  it('talks to the real backend unless mocks are asked for', () => {
    // The API lives in Backend/ and is proxied same-origin: nothing to configure.
    expect(shouldUseMock('', dev)).toBe(false);
    expect(shouldUseMock('', { VITE_API_URL: 'https://api.example.com' })).toBe(false);
  });

  it('honours the explicit opt-in and opt-out', () => {
    expect(shouldUseMock('?mock=1', dev)).toBe(true);
    expect(shouldUseMock('', { VITE_MOCK: '1' })).toBe(true);
    expect(shouldUseMock('?mock=0', { VITE_MOCK: '1' })).toBe(false);
    expect(shouldUseMock('', { VITE_MOCK: '0' })).toBe(false);
  });

  it('never mocks a production build that did not opt in, whatever the URL says', () => {
    // The mock layer is stubbed out of such a build, so `?mock=1` must not try
    // to load it.
    expect(shouldUseMock('?mock=1', { PROD: true })).toBe(false);
    expect(shouldUseMock('', { PROD: true })).toBe(false);
  });

  it('keeps the build-time opt-in for a demo deployment', () => {
    expect(shouldUseMock('', { PROD: true, VITE_MOCK: '1' })).toBe(true);
  });
});

describe('rearmMockWorkerOnVisible', () => {
  /** A stand-in for `document` with a switchable visibilityState. */
  function fakeTarget(visibilityState) {
    const listeners = new Set();
    return {
      visibilityState,
      addEventListener: (type, fn) => type === 'visibilitychange' && listeners.add(fn),
      removeEventListener: (type, fn) => listeners.delete(fn),
      emit: () => listeners.forEach((fn) => fn()),
      get listenerCount() {
        return listeners.size;
      },
    };
  }

  it('re-activates the worker when the tab becomes visible again', () => {
    const postMessage = vi.fn();
    const target = fakeTarget('hidden');
    rearmMockWorkerOnVisible({ target, worker: { controller: { postMessage } } });

    target.emit();
    expect(postMessage).not.toHaveBeenCalled();

    target.visibilityState = 'visible';
    target.emit();
    expect(postMessage).toHaveBeenCalledWith('MOCK_ACTIVATE');
  });

  it('posts nothing while no worker controls the page', () => {
    const target = fakeTarget('visible');
    const worker = { controller: null };
    const cleanup = rearmMockWorkerOnVisible({ target, worker });
    target.emit();
    expect(worker.controller).toBeNull();
    expect(cleanup).toEqual(expect.any(Function));
  });

  it('arms a worker that attaches after the listener is registered', () => {
    const target = fakeTarget('visible');
    const postMessage = vi.fn();
    const worker = { controller: null };
    rearmMockWorkerOnVisible({ target, worker });

    worker.controller = { postMessage };
    target.emit();
    expect(postMessage).toHaveBeenCalledWith('MOCK_ACTIVATE');
  });

  it('does nothing outside the browser (no service worker API)', () => {
    const target = fakeTarget('visible');
    expect(rearmMockWorkerOnVisible({ target, worker: undefined })).toEqual(expect.any(Function));
    expect(target.listenerCount).toBe(0);
  });

  it('can be torn down', () => {
    const target = fakeTarget('visible');
    const cleanup = rearmMockWorkerOnVisible({ target, worker: { controller: {} } });
    cleanup();
    expect(target.listenerCount).toBe(0);
  });

  it('re-arms on focus, because an occluded window stays "visible"', () => {
    const postMessage = vi.fn();
    const focusListeners = new Set();
    const focusTarget = {
      addEventListener: (_type, fn) => focusListeners.add(fn),
      removeEventListener: (_type, fn) => focusListeners.delete(fn),
    };
    const cleanup = rearmMockWorkerOnVisible({
      target: fakeTarget('visible'),
      worker: { controller: { postMessage } },
      focusTarget,
    });

    focusListeners.forEach((fn) => fn());
    expect(postMessage).toHaveBeenCalledWith('MOCK_ACTIVATE');

    cleanup();
    expect(focusListeners.size).toBe(0);
  });
});

/** A stand-in for `navigator.serviceWorker`, with a switchable reply. */
function fakeWorker({ installing = false } = {}) {
  const listeners = new Set();
  const postMessage = vi.fn();
  return {
    controller: { postMessage },
    postMessage,
    addEventListener: (type, fn) => type === 'message' && listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
    reply: (data) => listeners.forEach((fn) => fn({ data })),
    getRegistration: vi.fn(async () => (installing ? { scope: '/' } : null)),
    get listenerCount() {
      return listeners.size;
    },
  };
}

/** Let the arming helper finish its promise chain before the worker replies. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ensureMockWorkerArmed', () => {
  it('asks the worker to claim the page and resolves once it confirms', async () => {
    const worker = fakeWorker();
    const armed = ensureMockWorkerArmed({ worker, mock: true });
    await flush();
    worker.reply({ type: 'MOCKING_ENABLED' });

    await expect(armed).resolves.toBe(true);
    expect(worker.postMessage).toHaveBeenCalledWith('MOCK_ACTIVATE');
    // The confirmation listener does not outlive the answer.
    expect(worker.listenerCount).toBe(0);
  });

  it('never touches a worker when mocks are off (a real API is not delayed)', async () => {
    // The real API case: an app-served PWA also owns a service worker, so the
    // guard has to be the mock switch — not the presence of a worker.
    const worker = fakeWorker({ installing: true });
    worker.controller = null;

    await expect(ensureMockWorkerArmed({ worker, mock: false })).resolves.toBe(false);
    expect(worker.getRegistration).not.toHaveBeenCalled();
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it('gives up at once when no registration is installing', async () => {
    const worker = fakeWorker();
    worker.controller = null;
    await expect(ensureMockWorkerArmed({ worker, mock: true })).resolves.toBe(false);
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it('waits for a worker that is still installing, then arms it', async () => {
    const worker = fakeWorker({ installing: true });
    worker.controller = null;
    const armed = ensureMockWorkerArmed({ worker, mock: true });

    // Boot restore fired before the worker claimed the page.
    await flush();
    worker.controller = { postMessage: worker.postMessage };
    window.dispatchEvent(new Event('controllerchange'));
    await flush();
    worker.reply({ type: 'MOCKING_ENABLED' });

    await expect(armed).resolves.toBe(true);
    expect(worker.postMessage).toHaveBeenCalledWith('MOCK_ACTIVATE');
  });

  it('keeps the confirmation it was already given, even before a controller', async () => {
    // The listener must go on at call time, not after an await: a second caller
    // (StrictMode) or a fast worker would otherwise lose the answer.
    const worker = fakeWorker({ installing: true });
    worker.controller = null;
    const armed = ensureMockWorkerArmed({ worker, mock: true, controllerTimeoutMs: 20 });
    worker.reply({ type: 'MOCKING_ENABLED' });

    await expect(armed).resolves.toBe(true);
  });

  it('stops waiting for a controller that never claims the page', async () => {
    const worker = fakeWorker({ installing: true });
    worker.controller = null;
    await expect(
      ensureMockWorkerArmed({ worker, mock: true, controllerTimeoutMs: 50 }),
    ).resolves.toBe(false);
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it('stops waiting when the worker never answers', async () => {
    vi.useFakeTimers();
    try {
      const armed = ensureMockWorkerArmed({
        worker: fakeWorker(),
        mock: true,
        armTimeoutMs: 1_000,
      });
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(armed).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('keepMockWorkerArmed', () => {
  it('re-arms on every tick and stops when cleaned up', () => {
    vi.useFakeTimers();
    try {
      const worker = fakeWorker();
      const stop = keepMockWorkerArmed({ worker, intervalMs: 5_000 });

      vi.advanceTimersByTime(10_000);
      expect(worker.postMessage).toHaveBeenCalledTimes(2);

      stop();
      vi.advanceTimersByTime(10_000);
      expect(worker.postMessage).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is a no-op outside the browser', () => {
    expect(keepMockWorkerArmed({ worker: undefined })).toEqual(expect.any(Function));
  });
});
