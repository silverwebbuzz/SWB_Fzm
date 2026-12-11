import { Injectable, UnauthorizedException } from '@nestjs/common';
import Redis from 'ioredis';
import { createRemoteJWKSet, JWTPayload, jwtVerify } from 'jose';
import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config/config';
import { InjectRedis } from '../redis/redis.module';

export interface StaffClaims extends JWTPayload {
  sub: string;
  email?: string;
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

/**
 * OpenID Connect authorization-code flow with PKCE against the Keycloak staff realm.
 * The browser talks to Keycloak on its public URL; the API exchanges codes and fetches
 * keys over the internal Docker network.
 */
@Injectable()
export class OidcService {
  readonly issuer = `${config.KEYCLOAK_PUBLIC_URL}/realms/${config.KEYCLOAK_REALM}`;
  private readonly internalBase = `${config.KEYCLOAK_INTERNAL_URL}/realms/${config.KEYCLOAK_REALM}/protocol/openid-connect`;
  private readonly jwks = createRemoteJWKSet(new URL(`${this.internalBase}/certs`));

  constructor(@InjectRedis() private readonly redis: Redis) {}

  /** `origin` is the tenant's back-office origin; Keycloak only accepts redirect URIs registered on the client. */
  async begin(returnTo: string, locale: string, origin: string): Promise<string> {
    const redirectUri = `${origin}/api/auth/callback`;
    const state = randomBytes(24).toString('base64url');
    const nonce = randomBytes(24).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const pending: PendingLogin = { nonce, verifier, returnTo, redirectUri };
    await this.redis.set(`oidc:${state}`, JSON.stringify(pending), 'EX', 600);

    const url = new URL(`${this.issuer}/protocol/openid-connect/auth`);
    url.search = new URLSearchParams({
      client_id: config.KEYCLOAK_CLIENT_ID,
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
        client_id: config.KEYCLOAK_CLIENT_ID,
        client_secret: config.KEYCLOAK_CLIENT_SECRET,
        code_verifier: pending.verifier,
      }),
    });
    if (!res.ok) throw new UnauthorizedException('code_exchange_failed');
    const tokens = (await res.json()) as { id_token?: string };
    if (!tokens.id_token) throw new UnauthorizedException('no_id_token');

    const { payload } = await jwtVerify(tokens.id_token, this.jwks, {
      issuer: this.issuer,
      audience: config.KEYCLOAK_CLIENT_ID,
    });
    if (payload.nonce !== pending.nonce) throw new UnauthorizedException('nonce_mismatch');
    return { claims: payload as StaffClaims, idToken: tokens.id_token, returnTo: pending.returnTo };
  }

  logoutUrl(origin: string, idToken?: string): string {
    const url = new URL(`${this.issuer}/protocol/openid-connect/logout`);
    const params = new URLSearchParams({ client_id: config.KEYCLOAK_CLIENT_ID, post_logout_redirect_uri: `${origin}/login?signedOut=1` });
    if (idToken) params.set('id_token_hint', idToken);
    url.search = params.toString();
    return url.toString();
  }
}
