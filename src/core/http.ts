import { Capacitor, CapacitorHttp } from '@capacitor/core';

export class HttpError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super('The provider returned HTTP ' + status + '.');
  }
}

export function query(url: string, params: Record<string, string | number>) {
  return url + '?' + new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)])).toString();
}

function parseError(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

function errorCode(data: unknown) {
  const code = (data as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

function nativeJson<T>(url: string, signal: AbortSignal, timeout: number, userAgent: string, body?: object) {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) { stop(); return; }
    signal.addEventListener('abort', stop, { once: true });
    const options = {
      url, connectTimeout: timeout, readTimeout: timeout, responseType: 'json' as const,
      headers: { Accept: 'application/json', 'User-Agent': userAgent },
    };
    const work = body ? CapacitorHttp.post({ ...options, data: body, headers: { ...options.headers, 'Content-Type': 'application/json' } })
      : CapacitorHttp.get(options);
    void work.then(reply => {
      if (reply.status < 200 || reply.status >= 300) {
        const data = typeof reply.data === 'string' && (reply.status === 403 || reply.status === 404) ? parseError(reply.data) : reply.data;
        throw new HttpError(reply.status, errorCode(data));
      }
      resolve(typeof reply.data === 'string' ? JSON.parse(reply.data) as T : reply.data as T);
    }).catch(reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

export async function request<T>(url: string, signal?: AbortSignal, timeout = 8500, userAgent = 'Seraphon/1.0 (Android audio player)', body?: object): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException('The provider took too long to respond.', 'TimeoutError')), timeout);
  try {
    if (Capacitor.isNativePlatform() && /^https?:\/\//i.test(url)) return await nativeJson<T>(url, controller.signal, Math.max(500, timeout), userAgent, body);
    const response = await fetch(url, {
      signal: controller.signal, headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) }, credentials: 'omit',
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const data = response.status === 403 || response.status === 404 ? await response.json().catch(() => undefined) : undefined;
      throw new HttpError(response.status, errorCode(data));
    }
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
