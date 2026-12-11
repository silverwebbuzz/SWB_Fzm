import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestContext {
  requestId: string;
  ip?: string;
  userAgent?: string;
  actor?: { id: string; email: string };
  /** The tenant every database query is scoped to (see prisma/tenant-extension.ts). */
  tenantId?: string;
  /**
   * Public origin the browser used (e.g. https://backoffice.zone.ae or https://portal.zone.ae), set only when the
   * host is one of the tenant's domains. Used for sign-in redirects and links.
   */
  origin?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function currentContext(): RequestContext | undefined {
  return storage.getStore();
}

/** The origin the browser used for this request, or `fallback` (ADMIN_URL, PORTAL_URL) when the host is not a tenant domain. */
export function currentOrigin(fallback: string): string {
  return storage.getStore()?.origin ?? fallback;
}

/** The current tenant id, or an error if none is set. */
export function requireTenantId(): string {
  const id = storage.getStore()?.tenantId;
  if (!id) throw new Error('No tenant in the current context');
  return id;
}

/**
 * Runs work for one tenant outside an HTTP request (queue jobs, timers, scripts).
 * Every tenant-scoped query inside `fn` is limited to that tenant.
 */
export function runForTenant<T>(tenantId: string, fn: () => Promise<T>, actor?: { id: string; email: string }): Promise<T> {
  return storage.run({ requestId: `job-${randomUUID()}`, tenantId, actor }, fn);
}

/** Gives every request an id and a place to record the signed-in actor (read by the audit log). */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.headers['x-request-id'];
  const requestId = typeof incoming === 'string' && incoming.length <= 64 ? incoming : randomUUID();
  res.setHeader('x-request-id', requestId);
  storage.run({ requestId, ip: req.ip, userAgent: req.headers['user-agent']?.slice(0, 300) }, next);
}
