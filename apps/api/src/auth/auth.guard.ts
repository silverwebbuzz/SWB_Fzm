import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../common/decorators';
import { currentContext } from '../common/request-context';
import { AccessService } from './access.service';
import { SESSION_COOKIE, SessionService } from './session.service';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Global guard: every route needs a valid staff session unless marked @Public().
 * Mutating requests must carry the X-SWB-CSRF header, which a cross-site form cannot send.
 * Routes marked @RequirePermissions() also need every listed permission.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: unknown }>();
    const sid: string | undefined = req.cookies?.[SESSION_COOKIE];
    if (!sid) throw new UnauthorizedException('not_signed_in');
    const session = await this.sessions.get(sid);
    if (!session) throw new UnauthorizedException('session_expired');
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
}
