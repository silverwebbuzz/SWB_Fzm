jest.mock('../config/config', () => ({ config: { SESSION_TTL_HOURS: 8 } }));

import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CUSTOMER_KEY, IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../common/decorators';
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

const customer = { id: 'c1', email: 'c@d.e', firstName: 'C', lastName: 'D', phone: null, locale: 'en', status: 'ACTIVE' };

function makeGuard(meta: Record<string, unknown>, session: unknown = { userId: 'u1', tenantId: T1 }, loaded: unknown = user, loadedCustomer: unknown = customer) {
  const reflector = { getAllAndOverride: (key: string) => meta[key] } as unknown as Reflector;
  const sessions = { get: jest.fn().mockResolvedValue(session), destroy: jest.fn() };
  const access = { loadAuthUser: jest.fn().mockResolvedValue(loaded) };
  const prisma = { customerUser: { findUnique: jest.fn().mockResolvedValue(loadedCustomer) } };
  return new AuthGuard(reflector, sessions as never, access as never, prisma as never);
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

  it('refuses a customer session on staff routes', async () => {
    const req = { method: 'GET', cookies: { swb_sid: 's' }, headers: {} };
    await expect(inTenant(() => makeGuard({}, { userId: 'c1', tenantId: T1, kind: 'customer' }).canActivate(context(req)))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  describe('customer routes', () => {
    const csession = { userId: 'c1', tenantId: T1, kind: 'customer' };

    it('need the customer cookie, not the staff one', async () => {
      const req = { method: 'GET', cookies: { swb_sid: 's' }, headers: {} };
      await expect(inTenant(() => makeGuard({ [CUSTOMER_KEY]: true }, csession).canActivate(context(req)))).rejects.toThrow('not_signed_in');
    });

    it('refuse a staff session', async () => {
      const req = { method: 'GET', cookies: { swb_csid: 's' }, headers: {} };
      await expect(inTenant(() => makeGuard({ [CUSTOMER_KEY]: true }, { userId: 'u1', tenantId: T1, kind: 'staff' }).canActivate(context(req)))).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('attach the customer and still require the CSRF header on changes', async () => {
      const get: Record<string, unknown> = { method: 'GET', cookies: { swb_csid: 's' }, headers: {} };
      await expect(inTenant(() => makeGuard({ [CUSTOMER_KEY]: true }, csession).canActivate(context(get)))).resolves.toBe(true);
      expect(get.customer).toMatchObject({ id: 'c1', sessionId: 's', tenantId: T1 });
      const post = { method: 'POST', cookies: { swb_csid: 's' }, headers: {} };
      await expect(inTenant(() => makeGuard({ [CUSTOMER_KEY]: true }, csession).canActivate(context(post)))).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('end the session of a deactivated customer', async () => {
      const req = { method: 'GET', cookies: { swb_csid: 's' }, headers: {} };
      await expect(inTenant(() => makeGuard({ [CUSTOMER_KEY]: true }, csession, user, { ...customer, status: 'INACTIVE' }).canActivate(context(req)))).rejects.toThrow('account_inactive');
    });
  });
});
