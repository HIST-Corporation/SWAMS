// @ts-check
/**
 * Email adapter — the Resend call is faked, so this test never touches the
 * network. It covers the statuses the people routes report to HR.
 *
 * Run: `PORT=4000 node --test tests/email.test.js`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmailSender, startSetupLinkEmail } from '../src/common/email.js';

const CONFIG = {
  EMAIL_ADAPTER: 'resend',
  RESEND_API_KEY: 'test-key',
  EMAIL_FROM: 'no-reply@swams.example.com',
};

const message = { to: 'new@example.com', subject: 'Set your password', text: 'link', html: '<p>link</p>' };

const SETUP = {
  to: 'new@example.com',
  name: 'Nabin Test',
  url: 'http://localhost:5173/reset-password?token=abc',
  expiresAt: new Date(Date.now() + 86_400_000),
};

test('email: Resend gets the message and its key, and reports sent', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, text: async () => '' };
  };
  const sender = createEmailSender(CONFIG, { fetchImpl });

  assert.equal(await sender.send(message), 'sent');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-key');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.from, CONFIG.EMAIL_FROM);
  assert.equal(body.to, message.to);
  assert.equal(body.subject, message.subject);
  assert.equal(body.text, message.text);
});

test('email: a rejected provider call is failed, not thrown', async () => {
  const sender = createEmailSender(CONFIG, {
    fetchImpl: async () => ({ ok: false, status: 422, text: async () => 'bad from address' }),
  });
  assert.equal(await sender.send(message), 'failed');
});

test('email: a network error is failed, not thrown', async () => {
  const sender = createEmailSender(CONFIG, {
    fetchImpl: async () => {
      throw new Error('connect ECONNREFUSED');
    },
  });
  assert.equal(await sender.send(message), 'failed');
});

test('email: no provider key means skipped', async () => {
  const sender = createEmailSender({ ...CONFIG, RESEND_API_KEY: '' }, {
    fetchImpl: async () => {
      throw new Error('must not be called');
    },
  });
  assert.equal(await sender.send(message), 'skipped');
});

test('email: a slow provider times out and is failed, not hung', async () => {
  const sender = createEmailSender(CONFIG, {
    timeoutMs: 20,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason));
      }),
  });
  assert.equal(await sender.send(message), 'failed');
});

test('email: the setup-link HTML escapes the saved employee name', async () => {
  let sentBody;
  let captured;
  const sent = new Promise((resolve) => {
    captured = resolve;
  });
  const sender = createEmailSender(CONFIG, {
    fetchImpl: async (_url, init) => {
      sentBody = JSON.parse(init.body);
      captured();
      return { ok: true, status: 200, text: async () => '' };
    },
  });

  await startSetupLinkEmail({ ...SETUP, name: '<script>alert(1)</script> & "Jo"' }, sender);
  await sent;

  assert.ok(!sentBody.html.includes('<script>'));
  assert.ok(sentBody.html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Jo&quot;'));
  // Plain text keeps the raw name; it is not HTML.
  assert.ok(sentBody.text.includes('Hello <script>alert(1)</script> & "Jo",'));
});

test('email: a slow provider does not hold the reply, which reports queued', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let reachedProvider;
  const providerCalled = new Promise((resolve) => {
    reachedProvider = resolve;
  });
  const sender = createEmailSender(CONFIG, {
    fetchImpl: async () => {
      await gate;
      reachedProvider();
      return { ok: true, status: 200, text: async () => '' };
    },
  });

  assert.equal(await startSetupLinkEmail(SETUP, sender), 'queued', 'the reply does not wait');
  release();
  await providerCalled;
});

test('email: the log adapter reports logged at once, not queued', async () => {
  const sender = createEmailSender(
    { ...CONFIG, EMAIL_ADAPTER: 'log' },
    {
      fetchImpl: async () => {
        throw new Error('must not be called');
      },
    },
  );
  assert.equal(await startSetupLinkEmail(SETUP, sender), 'logged');
});

test('email: no provider key reports skipped at once, not queued', async () => {
  const sender = createEmailSender(
    { ...CONFIG, RESEND_API_KEY: '' },
    {
      fetchImpl: async () => {
        throw new Error('must not be called');
      },
    },
  );
  assert.equal(await startSetupLinkEmail(SETUP, sender), 'skipped');
});
