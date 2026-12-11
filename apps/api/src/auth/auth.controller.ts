import { Controller, Get, HttpCode, Logger, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser, Public } from '../common/decorators';
import { config } from '../config/config';
import { AccessService, LoginError } from './access.service';
import { safeReturnTo } from '../common/return-to';
import { currentContext, currentOrigin } from '../common/request-context';
import { OidcService } from './oidc.service';
import { SESSION_COOKIE, SessionService } from './session.service';

@Controller('auth')
export class AuthController {
  private readonly log = new Logger(AuthController.name);

  constructor(
    private readonly oidc: OidcService,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  /** Starts sign-in: redirects the browser to the Keycloak staff login page. */
  @Public()
  @Get('login')
  async login(@Query('returnTo') returnTo: string, @Req() req: Request, @Res() res: Response) {
    const locale = req.cookies?.NEXT_LOCALE === 'ar' ? 'ar' : 'en';
    res.redirect(302, await this.oidc.begin(safeReturnTo(returnTo), locale, currentOrigin(config.ADMIN_URL)));
  }

  /** Keycloak sends the browser back here with an authorization code. */
  @Public()
  @Get('callback')
  async callback(@Query() q: Record<string, string>, @Res() res: Response) {
    const origin = currentOrigin(config.ADMIN_URL);
    const fail = (code: string) => res.redirect(302, `${origin}/login?error=${encodeURIComponent(code)}`);
    if (q.error) return fail(q.error === 'access_denied' ? 'access_denied' : 'login_failed');
    if (!q.code || !q.state) return fail('login_failed');

    const tenantId = currentContext()?.tenantId;
    if (!tenantId) return fail('unknown_tenant');
    try {
      const { claims, idToken, returnTo } = await this.oidc.complete(q.code, q.state);
      const user = await this.access.resolveLogin(claims);
      const sid = await this.sessions.create(user.id, tenantId, idToken);
      res.cookie(SESSION_COOKIE, sid, {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.COOKIE_SECURE,
        path: '/',
        maxAge: 24 * 3600 * 1000,
      });
      res.cookie('NEXT_LOCALE', user.locale, { sameSite: 'lax', secure: config.COOKIE_SECURE, path: '/', maxAge: 365 * 24 * 3600 * 1000 });
      await this.audit.record({
        action: 'auth.login', entityType: 'StaffUser', entityId: user.id,
        summary: `${user.email} signed in`, actor: { id: user.id, email: user.email },
      });
      return res.redirect(302, `${origin}${returnTo}`);
    } catch (err) {
      if (err instanceof LoginError) {
        await this.audit.record({ action: 'auth.login_denied', entityType: 'StaffUser', summary: `Sign-in refused: ${err.code}` });
        return fail(err.code);
      }
      this.log.warn(`Login failed: ${(err as Error).message}`);
      return fail('login_failed');
    }
  }

  /** Ends the local session and returns the Keycloak logout URL for the browser to visit. */
  @Post('logout')
  @HttpCode(200)
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    const session = await this.sessions.destroy(user.sessionId);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    await this.audit.record({ action: 'auth.logout', entityType: 'StaffUser', entityId: user.id, summary: `${user.email} signed out` });
    return { logoutUrl: this.oidc.logoutUrl(currentOrigin(config.ADMIN_URL), session?.idToken) };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    const { sessionId: _sid, tenantId: _t, ...rest } = user;
    return rest;
  }
}
