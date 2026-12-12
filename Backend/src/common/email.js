// @ts-check
/**
 * Transactional email — one small adapter, chosen by EMAIL_ADAPTER.
 *
 * `resend` posts to the Resend API; `log` prints the message to the app log so
 * development works with no account. Email is best-effort: a failure is logged
 * and reported as `failed`, never thrown, because the record it belongs to is
 * already written.
 */
import { env } from '../config/env.js';
import { logger } from './logger.js';

const RESEND_URL = 'https://api.resend.com/emails';
/** How long to wait for Resend before the request gives up. */
const RESEND_TIMEOUT_MS = 10_000;

/**
 * Make text safe to place in HTML: an employee name can hold `<`, `&` or quotes.
 * @param {string} value
 */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Build a sender from the environment. `fetchImpl` and `timeoutMs` are seams
 * for tests.
 * @param {import('../config/env.js').AppEnv} config
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 */
export function createEmailSender(config, { fetchImpl = fetch, timeoutMs = RESEND_TIMEOUT_MS } = {}) {
  const adapter = config.EMAIL_ADAPTER;

  /** @returns {Promise<'sent' | 'logged' | 'skipped' | 'failed'>} */
  async function send({ to, subject, text, html }) {
    if (adapter === 'log') {
      logger.info({ to, subject, text }, 'email: log adapter');
      return 'logged';
    }
    // No key means a misconfigured or unfinished setup: skip rather than fail
    // the request that triggered the email.
    if (!config.RESEND_API_KEY) {
      logger.warn({ to, subject }, 'email: RESEND_API_KEY is empty, message not sent');
      return 'skipped';
    }
    try {
      const response = await fetchImpl(RESEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: config.EMAIL_FROM, to, subject, text, html }),
        // A slow provider must not hold the HTTP request open.
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        logger.error({ to, status: response.status, detail }, 'email: Resend rejected the message');
        return 'failed';
      }
      return 'sent';
    } catch (error) {
      logger.error({ to, err: error }, 'email: request to Resend failed');
      return 'failed';
    }
  }

  return { adapter, send, isNetworkSend: adapter === 'resend' && Boolean(config.RESEND_API_KEY) };
}

/** The sender this process uses (built once from `env`). */
export const emailSender = createEmailSender(env);

/**
 * The one-time password setup link HR can also copy by hand.
 * @param {string} token
 */
export function setupLinkUrl(token) {
  return `${env.APP_BASE_URL.replace(/\/$/, '')}/reset-password?token=${token}`;
}

/**
 * Build the setup-link message. The token is in the link only; the text says
 * how long it lasts and that an older link stops working.
 * @param {{ name: string, url: string, expiresAt: Date }} input
 */
export function setupLinkEmail({ name, url, expiresAt }) {
  const days = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / 86_400_000));
  const subject = 'Set your SWAMS password';
  const text = [
    `Hello ${name},`,
    '',
    'Your HR team created an account for you. Open this link to set your password:',
    url,
    '',
    `The link works once and expires in ${days} day${days === 1 ? '' : 's'}.`,
    'If a newer link is sent later, this one stops working.',
  ].join('\n');
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(url);
  const html = [
    `<p>Hello ${safeName},</p>`,
    '<p>Your HR team created an account for you. Open this link to set your password:</p>',
    `<p><a href="${safeUrl}">${safeUrl}</a></p>`,
    `<p>The link works once and expires in ${days} day${days === 1 ? '' : 's'}.</p>`,
    '<p>If a newer link is sent later, this one stops working.</p>',
  ].join('');
  return { subject, text, html };
}

/**
 * Tell an employee their setup link, through one sender.
 * @param {ReturnType<typeof createEmailSender>} sender
 * @param {{ to: string, name: string, url: string, expiresAt: Date }} input
 */
function sendSetupLinkEmailWith(sender, { to, name, url, expiresAt }) {
  const { subject, text, html } = setupLinkEmail({ name, url, expiresAt });
  return sender.send({ to, subject, text, html });
}

/**
 * Send the setup link without holding the response. A provider call can be slow
 * (up to the timeout), so it runs on after the response and reports `queued`.
 * The log adapter and the no-key case finish at once, so they report their real
 * status.
 * @param {ReturnType<typeof createEmailSender>} sender
 */
export function createSetupLinkMailer(sender) {
  /** @type {Set<Promise<'sent' | 'logged' | 'skipped' | 'failed'>>} */
  const pending = new Set();

  /** @returns {Promise<'sent' | 'logged' | 'skipped' | 'queued'>} */
  async function start(input) {
    if (!sender.isNetworkSend) return sendSetupLinkEmailWith(sender, input);
    const send = sendSetupLinkEmailWith(sender, input);
    pending.add(send);
    send.finally(() => pending.delete(send)).catch(() => {});
    return 'queued';
  }

  /** Wait for emails still on their way (tests, graceful shutdown). */
  async function settle() {
    await Promise.allSettled([...pending]);
  }

  return { start, settle };
}

/** The mailer this process uses (built once from `env`). */
export const setupLinkMailer = createSetupLinkMailer(emailSender);
