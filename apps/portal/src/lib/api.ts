/** Thin fetch wrapper for the NestJS API (proxied at /api). */
export class ApiError extends Error {
  constructor(public status: number, public body: unknown) {
    super(messageFrom(body) ?? `Request failed (${status})`);
  }
  /** Per-field problems, keyed like `names.0` or `people.2.passportNumber`. */
  get fieldErrors(): Record<string, string> {
    return ((this.body as { fieldErrors?: Record<string, string> } | null)?.fieldErrors) ?? {};
  }
  /** Per-step problems from checkout or resubmit. */
  get stepErrors(): Record<string, Record<string, string>> {
    return ((this.body as { stepErrors?: Record<string, Record<string, string>> } | null)?.stepErrors) ?? {};
  }
}

function messageFrom(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const m = (body as { message?: unknown }).message;
  if (Array.isArray(m)) return m.join('. ');
  if (typeof m === 'string') return m;
  return undefined;
}

type ApiInit = Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit };

export async function api<T = unknown>(path: string, init: ApiInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('x-swb-csrf', '1');
  let body = init.body;
  if (init.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(init.json);
  }
  const res = await fetch(`/api${path}`, { ...init, headers, body, credentials: 'same-origin' });
  if (res.status === 401) {
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = `/login?error=session_expired&returnTo=${returnTo}`;
    }
    throw new ApiError(401, null);
  }
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function upload(file: File): Promise<UploadedFile> {
  const form = new FormData();
  form.append('file', file);
  return api<UploadedFile>('/portal/files', { method: 'POST', body: form });
}

export interface UploadedFile { id: string; originalName: string; mimeType: string; size: number }

export const fileUrl = (id: string) => `/api/portal/files/${id}/content`;

export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : '';
}
