export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

/** Fetch with timeout + backoff on 429/5xx. Native RN fetch has no CORS limits. */
export async function httpRequest(url: string, opts: FetchOptions = {}): Promise<Response> {
  const { timeoutMs = 20000, retries = 2, method = 'GET', headers, body, signal } = opts;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort);
    try {
      const res = await fetch(url, { method, headers, body, signal: controller.signal });
      if (!res.ok) {
        if ((res.status === 429 || res.status >= 500) && attempt < retries && !signal?.aborted) {
          await sleep(700 * (attempt + 1));
          continue;
        }
        throw new ApiError(`Request failed (${res.status})`, res.status);
      }
      return res;
    } catch (e) {
      lastError = e;
      if (signal?.aborted) throw new ApiError('Cancelled');
      if (e instanceof ApiError) throw e;
      if (attempt < retries) {
        await sleep(700 * (attempt + 1));
        continue;
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
  throw lastError instanceof Error ? lastError : new ApiError('Network request failed');
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  const res = await httpRequest(url, opts);
  const json = await res.json().catch(() => null);
  if (json == null) throw new ApiError('Invalid JSON response');
  return json as T;
}

export async function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  const res = await httpRequest(url, opts);
  return res.text();
}

export async function fetchBytes(url: string, opts: FetchOptions = {}): Promise<Uint8Array> {
  const res = await httpRequest(url, { timeoutMs: 30000, retries: 1, ...opts });
  const buffer = await res.arrayBuffer();
  return new Uint8Array(buffer);
}