/**
 * GlowVai Vendor App: the one HTTP client for the GlowVai vendor API (https://glowvai.in/api/vendor/*).
 *
 * Every call sends the signed-in vendor's Firebase ID token. The server checks who the vendor is,
 * applies rate limits and writes Firestore (glowvai-38bde) itself; the app never writes the database.
 * Contract: docs/VENDOR_API.md.
 */
import { getFirebaseAuth } from '../../config/firebase';
import { ENV, CLIENT_HEADERS } from '../../config/env';
import { setConnectionStatus } from '../connection';
import { readCache, writeCache } from '../responseCache';
import { describeFailure, FAILURE_COPY, NOT_AVAILABLE_CODE } from './errorRules';

/** A failed call, with copy that is safe to show the vendor as is. */
export class VendorApiError extends Error {
  status: number;
  code: string;
  /** Extra fields the server sent with the error (for example `missing` items on OUT_OF_STOCK). */
  details: Record<string, unknown>;
  constructor(message: string, status: number, code: string, details: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const NETWORK_ERROR_COPY = "Can't reach GlowVai. Check your internet and try again.";

export const SLOW_ERROR_COPY = 'GlowVai is taking longer than usual to answer. Please try again in a moment.';

/** True when GlowVai's site answers quickly: then a failed call means a slow server, not a phone without internet. */
async function serverReachable(): Promise<boolean> {
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
    try {
      await fetch(`${baseUrl()}/`, { method: 'HEAD', signal: ctrl?.signal });
      return true;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

export function friendlyError(err: unknown): string {
  if (err instanceof VendorApiError) return err.message;
  return NETWORK_ERROR_COPY;
}

/** True when the failure means the route is not live yet (shown as "This is not available yet"). */
export function isNotAvailableError(err: unknown): boolean {
  return err instanceof VendorApiError && err.code === NOT_AVAILABLE_CODE;
}

const baseUrl = (): string => ENV.apiUrl.replace(/\/+$/, '');

/** The current Firebase ID token, or null when nobody is signed in. */
async function idToken(forceRefresh = false): Promise<string | null> {
  try {
    const user = getFirebaseAuth().currentUser;
    return user ? await user.getIdToken(forceRefresh) : null;
  } catch {
    return null;
  }
}

import { attemptTimeout, needsWarm, TIMEOUT_MS } from './timeouts';
const MAX_RETRIES = 2;
const BACKOFF_BASE_MS = 600;
const RETRY_AFTER_CAP_MS = 8_000;

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Exponential backoff with jitter: about 0.6 s, then 1.2 s. */
const backoff = (attempt: number) => BACKOFF_BASE_MS * 2 ** attempt * (0.75 + Math.random() * 0.5);

/** The server's Retry-After (seconds or a date) in ms, capped, or null. */
function retryAfterMs(res: Response): number | null {
  const raw = res.headers?.get?.('Retry-After');
  if (!raw) return null;
  const secs = Number(raw);
  const ms = Number.isFinite(secs) ? secs * 1000 : Date.parse(raw) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, RETRY_AFTER_CAP_MS) : null;
}

let lastOkAt = 0;

/** After a quiet spell, one quick call to the API host so a dead connection is dropped now, not after a full timeout. Never throws. */
async function warm(): Promise<void> {
  if (!needsWarm(lastOkAt, Date.now())) return;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 3_000) : null;
  try {
    await fetch(`${baseUrl()}/api/health`, { method: 'GET', signal: ctrl?.signal, headers: { Accept: 'application/json' } });
    lastOkAt = Date.now();
  } catch {
    // The real call below tries again on a fresh connection.
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number = TIMEOUT_MS): Promise<Response> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
  try {
    return await fetch(url, { ...init, signal: ctrl?.signal });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface VendorFetchInit {
  method?: string;
  body?: unknown;
  /**
   * Retry network failures, timeouts, 429 and 5xx up to twice with backoff. Default: true for GET only.
   * Writes are never retried unless the caller marks them idempotent (the presence heartbeat).
   */
  retry?: boolean;
}

/** The one HTTP client: 12 s timeout, safe retries, Retry-After, saved copy of GET answers. */
async function request(path: string, init: VendorFetchInit, token: string): Promise<{ res: Response; data: Record<string, unknown> | null }> {
  const method = init.method ?? 'GET';
  const canRetry = init.retry ?? method === 'GET';
  // A write is tried a second time only when the connection itself failed straight away (a dead socket left from before the
  // app was in the background): the request never reached GlowVai, so repeating it cannot do anything twice.
  const attempts = canRetry ? MAX_RETRIES + 1 : 2;
  let lastErr: unknown = null;
  if (method !== 'GET') await warm();
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetchWithTimeout(`${baseUrl()}${path}`, {
        method,
        headers: {
          ...CLIENT_HEADERS,
          Authorization: `Bearer ${token}`,
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      }, attemptTimeout(canRetry, i));
      lastOkAt = Date.now();
      if (canRetry && i < attempts - 1 && (res.status === 429 || res.status >= 500)) {
        await sleep(retryAfterMs(res) ?? backoff(i));
        continue;
      }
      let data: Record<string, unknown> | null = null;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        data = null;
      }
      return { res, data };
    } catch (err) {
      lastErr = err;
      const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      // A write that timed out may have reached GlowVai: do not repeat it.
      if (!canRetry && timedOut) break;
      if (i < attempts - 1) await sleep(canRetry ? backoff(i) : 300);
    }
  }
  throw lastErr ?? new Error('network');
}

/**
 * Calls the vendor API and returns the parsed `{ ok: true, ... }` body.
 * Throws VendorApiError for every failure; network failures use NETWORK_ERROR_COPY.
 * A 401 is retried once with a fresh token (tokens expire after an hour).
 * GET answers are saved; when GlowVai cannot be reached the last saved answer is returned instead
 * and the connection state becomes "stale" (the header shows a small chip, screens keep their data).
 */
export async function vendorFetch<T>(path: string, init: VendorFetchInit = {}, retried = false): Promise<T> {
  const token = await idToken(retried);
  if (!token) throw new VendorApiError(FAILURE_COPY.UNAUTHENTICATED, 401, 'UNAUTHENTICATED');
  const isGet = (init.method ?? 'GET') === 'GET';
  const uid = isGet ? getFirebaseAuth().currentUser?.uid ?? null : null;
  let out: { res: Response; data: Record<string, unknown> | null };
  try {
    out = await request(path, init, token);
  } catch (netErr) {
    // The short reason (the error's name and the first words of its message, never a URL or a token) so a failure can be
    // told apart: a dead connection, a refused TLS handshake, a DNS failure or a timeout.
    const reason = netErr instanceof Error ? `${netErr.name}: ${netErr.message}`.replace(/https?:\/\/\S+/g, '').slice(0, 60) : 'unknown';
    // The internet may be fine and only this answer slow: then there is no "offline" chip and no "check your internet".
    const up = await serverReachable();
    if (uid) {
      const saved = await readCache<T>(uid, path);
      if (saved) {
        if (!up) setConnectionStatus('stale');
        return saved.data;
      }
    }
    if (up) throw new VendorApiError(SLOW_ERROR_COPY, 0, 'SLOW');
    setConnectionStatus('offline');
    throw new VendorApiError(`${NETWORK_ERROR_COPY} (${reason})`, 0, 'NETWORK');
  }
  const { res, data } = out;
  if (res.status === 401 && !retried) return vendorFetch<T>(path, init, true);
  if (!res.ok || !data || data.ok !== true) {
    if (res.status >= 500 && uid) {
      const saved = await readCache<T>(uid, path);
      if (saved) {
        setConnectionStatus('stale');
        return saved.data;
      }
    }
    const failure = describeFailure(res.status, data);
    throw new VendorApiError(failure.message, res.status, failure.code, failure.details);
  }
  setConnectionStatus('online');
  if (uid) writeCache(uid, path, data);
  return data as T;
}
