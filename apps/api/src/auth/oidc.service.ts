import { Injectable, UnauthorizedException } from '@nestjs/common';
import Redis from 'ioredis';
import { createRemoteJWKSet, JWTPayload, jwtVerify } from 'jose';
import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config/config';
import { InjectRedis } from '../redis/redis.module';

export interface StaffClaims extends JWTPayload {
  sub: string;
  email?: string;
  email_verified?: boolean;
  given_name?: string;
  family_name?: string;
}

interface PendingLogin {
  nonce: string;
  verifier: string;
  returnTo: string;
  /** Each tenant signs in on its own host; the callback must use the same redirect URI. */
  redirectUri: string;
}

interface OidcSettings {
  realm: string;
  clientId: string;
  clientSecret: string;
  /** Path of the callback on the app's origin, e.g. /api/auth/callback. */
  callbackPath: string;
  /** Where Keycloak sends the browser after sign-out, relative to the app's origin. */
  signedOutPath: string;
}

/**
 * OpenID Connect authorization-code flow with PKCE against one Keycloak realm.
 * The browser talks to Keycloak on its public URL; the API exchanges codes and fetches
 * keys over the internal Docker network.
 */
export class OidcClient {
  readonly issuer: string;
  private readonly internalBase: string;
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly redis: Redis, private readonly s: OidcSettings) {
    this.issuer = `${config.KEYCLOAK_PUBLIC_URL}/realms/${s.realm}`;
    this.internalBase = `${config.KEYCLOAK_INTERNAL_URL}/realms/${s.realm}/protocol/openid-connect`;
    this.jwks = createRemoteJWKSet(new URL(`${this.internalBase}/certs`));
  }

  /**
   * `origin` is the app's origin for this tenant; Keycloak only accepts redirect URIs registered on the client.
   * With `register`, the browser lands on Keycloak's sign-up page instead of the sign-in page.
   */
  async begin(returnTo: string, locale: string, origin: string, opts: { register?: boolean } = {}): Promise<string> {
    const redirectUri = `${origin}${this.s.callbackPath}`;
    const state = randomBytes(24).toString('base64url');
    const nonce = randomBytes(24).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const pending: PendingLogin = { nonce, verifier, returnTo, redirectUri };
    await this.redis.set(`oidc:${state}`, JSON.stringify(pending), 'EX', 600);

    const url = new URL(`${this.issuer}/protocol/openid-connect/${opts.register ? 'registrations' : 'auth'}`);
    url.search = new URLSearchParams({
      client_id: this.s.clientId,
      response_type: 'code',
      scope: 'openid email profile',
      redirect_uri: redirectUri,
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      ui_locales: locale,
    }).toString();
    return url.toString();
  }

  async complete(code: string, state: string): Promise<{ claims: StaffClaims; idToken: string; returnTo: string }> {
    const raw = await this.redis.getdel(`oidc:${state}`);
    if (!raw) throw new UnauthorizedException('login_expired');
    const pending = JSON.parse(raw) as PendingLogin;

    const res = await fetch(`${this.internalBase}/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: pending.redirectUri,
        client_id: this.s.clientId,
        client_secret: this.s.clientSecret,
        code_verifier: pending.verifier,
      }),
    });
    if (!res.ok) throw new UnauthorizedException('code_exchange_failed');
    const tokens = (await res.json()) as { id_token?: string };
    if (!tokens.id_token) throw new UnauthorizedException('no_id_token');

    const { payload } = await jwtVerify(tokens.id_token, this.jwks, { issuer: this.issuer, audience: this.s.clientId });
    if (payload.nonce !== pending.nonce) throw new UnauthorizedException('nonce_mismatch');
    return { claims: payload as StaffClaims, idToken: tokens.id_token, returnTo: pending.returnTo };
  }

  logoutUrl(origin: string, idToken?: string): string {
    const url = new URL(`${this.issuer}/protocol/openid-connect/logout`);
    const params = new URLSearchParams({ client_id: this.s.clientId, post_logout_redirect_uri: `${origin}${this.s.signedOutPath}` });
    if (idToken) params.set('id_token_hint', idToken);
    url.search = params.toString();
    return url.toString();
  }
}

/** Staff sign-in (Keycloak staff realm, back-office client). */
@Injectable()
export class OidcService extends OidcClient {
  constructor(@InjectRedis() redis: Redis) {
    super(redis, {
      realm: config.KEYCLOAK_REALM, clientId: config.KEYCLOAK_CLIENT_ID, clientSecret: config.KEYCLOAK_CLIENT_SECRET,
      callbackPath: '/api/auth/callback', signedOutPath: '/login?signedOut=1',
    });
  }
}

/** Customer sign-in and sign-up (Keycloak customer realm, portal client). */
@Injectable()
export class CustomerOidcService extends OidcClient {
  constructor(@InjectRedis() redis: Redis) {
    super(redis, {
      realm: config.KEYCLOAK_CUSTOMER_REALM, clientId: config.KEYCLOAK_PORTAL_CLIENT_ID, clientSecret: config.KEYCLOAK_PORTAL_CLIENT_SECRET,
      callbackPath: '/api/portal/auth/callback', signedOutPath: '/login?signedOut=1',
    });
  }
}
