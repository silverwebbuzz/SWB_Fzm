import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { CUSTOMER_KEY, IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../common/decorators';
import { currentContext } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from './access.service';
import { CUSTOMER_SESSION_COOKIE, SESSION_COOKIE, SessionService } from './session.service';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Global guard: every route needs a valid staff session unless marked @Public() or @CustomerRoute().
 * Customer routes need a portal session (its own cookie); staff routes refuse customer sessions.
 * Mutating requests must carry the X-SWB-CSRF header, which a cross-site form cannot send.
 * Routes marked @RequirePermissions() also need every listed staff permission.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: unknown; customer?: unknown }>();
    if (this.reflector.getAllAndOverride<boolean>(CUSTOMER_KEY, targets)) return this.customer(req);

    const sid: string | undefined = req.cookies?.[SESSION_COOKIE];
    if (!sid) throw new UnauthorizedException('not_signed_in');
    const session = await this.sessions.get(sid);
    if (!session || session.kind === 'customer') throw new UnauthorizedException('session_expired');
    // A session belongs to the tenant it signed in to; the host must still resolve to that tenant.
    const store = currentContext();
    if (!store?.tenantId || session.tenantId !== store.tenantId) throw new UnauthorizedException('wrong_tenant');

    if (MUTATING.has(req.method) && req.headers['x-swb-csrf'] !== '1') {
      throw new ForbiddenException('csrf_header_missing');
    }

    const user = await this.access.loadAuthUser(session.userId);
    if (!user) {
      await this.sessions.destroy(sid);
      throw new UnauthorizedException('account_inactive');
    }
    req.user = { ...user, sessionId: sid, tenantId: session.tenantId };
    store.actor = { id: user.id, email: user.email };

    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, targets) ?? [];
    const missing = required.filter((p) => !user.permissions.includes(p));
    if (missing.length) throw new ForbiddenException({ message: 'missing_permission', missing });
    return true;
  }

  private async customer(req: Request & { customer?: unknown }): Promise<boolean> {
    const sid: string | undefined = req.cookies?.[CUSTOMER_SESSION_COOKIE];
    if (!sid) throw new UnauthorizedException('not_signed_in');
    const session = await this.sessions.get(sid);
    if (!session || session.kind !== 'customer') throw new UnauthorizedException('session_expired');
    const store = currentContext();
    if (!store?.tenantId || session.tenantId !== store.tenantId) throw new UnauthorizedException('wrong_tenant');
    if (MUTATING.has(req.method) && req.headers['x-swb-csrf'] !== '1') throw new ForbiddenException('csrf_header_missing');

    const c = await this.prisma.customerUser.findUnique({ where: { id: session.userId } });
    if (!c || c.status !== 'ACTIVE') {
      await this.sessions.destroy(sid);
      throw new UnauthorizedException('account_inactive');
    }
    req.customer = { id: c.id, email: c.email, firstName: c.firstName, lastName: c.lastName, phone: c.phone, locale: c.locale, sessionId: sid, tenantId: session.tenantId };
    // The audit log records customers by email; their id is not a staff id.
    store.actor = { id: c.id, email: `customer:${c.email}` };
    return true;
  }
}
