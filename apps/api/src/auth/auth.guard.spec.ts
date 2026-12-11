jest.mock('../config/config', () => ({ config: { SESSION_TTL_HOURS: 8 } }));

import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../common/decorators';
import { runForTenant } from '../common/request-context';
import { AuthGuard } from './auth.guard';

const T1 = '11111111-1111-4111-8111-111111111111';
const T2 = '22222222-2222-4222-8222-222222222222';
/** Runs the guard as if the request's host resolved to tenant T1. */
const inTenant = <R>(fn: () => Promise<R>) => runForTenant(T1, fn);

function context(req: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const user = { id: 'u1', email: 'a@b.c', permissions: ['users.view'], roles: [], isSuperAdmin: false };

function makeGuard(meta: Record<string, unknown>, session: unknown = { userId: 'u1', tenantId: T1 }, loaded: unknown = user) {
  const reflector = { getAllAndOverride: (key: string) => meta[key] } as unknown as Reflector;
  const sessions = { get: jest.fn().mockResolvedValue(session), destroy: jest.fn() };
  const access = { loadAuthUser: jest.fn().mockResolvedValue(loaded) };
  return new AuthGuard(reflector, sessions as never, access as never);
}

describe('AuthGuard', () => {
  it('lets public routes through without a session', async () => {
    await expect(makeGuard({ [IS_PUBLIC_KEY]: true }).canActivate(context({}))).resolves.toBe(true);
  });

  it('rejects requests without a session cookie', async () => {
    await expect(makeGuard({}).canActivate(context({ cookies: {}, headers: {} }))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects mutating requests without the CSRF header', async () => {
    const req = { method: 'POST', cookies: { swb_sid: 's' }, headers: {} };
    await expect(inTenant(() => makeGuard({}).canActivate(context(req)))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects users missing a required permission', async () => {
    const req = { method: 'GET', cookies: { swb_sid: 's' }, headers: {} };
    await expect(inTenant(() => makeGuard({ [PERMISSIONS_KEY]: ['roles.manage'] }).canActivate(context(req)))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows users holding every required permission and attaches them to the request', async () => {
    const req: Record<string, unknown> = { method: 'POST', cookies: { swb_sid: 's' }, headers: { 'x-swb-csrf': '1' } };
    await expect(inTenant(() => makeGuard({ [PERMISSIONS_KEY]: ['users.view'] }).canActivate(context(req)))).resolves.toBe(true);
    expect(req.user).toMatchObject({ id: 'u1', sessionId: 's', tenantId: T1 });
  });

  it('ends the session of a deactivated user', async () => {
    const req = { method: 'GET', cookies: { swb_sid: 's' }, headers: {} };
    await expect(inTenant(() => makeGuard({}, { userId: 'u1', tenantId: T1 }, null).canActivate(context(req)))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a session used on another tenant’s host', async () => {
    const req = { method: 'GET', cookies: { swb_sid: 's' }, headers: {} };
    await expect(inTenant(() => makeGuard({}, { userId: 'u1', tenantId: T2 }).canActivate(context(req)))).rejects.toThrow('wrong_tenant');
  });
});
