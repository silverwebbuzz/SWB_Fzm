import { BadGatewayException, Global, Injectable, Logger, Module } from '@nestjs/common';
import { currentOrigin } from '../common/request-context';
import { config } from '../config/config';

export class KeycloakError extends BadGatewayException {
  constructor(readonly upstreamStatus: number, detail: string) {
    super({ message: 'identity_provider_error', upstreamStatus, detail: detail.slice(0, 300) });
  }
}

interface KcUser {
  id: string;
  email?: string;
  enabled: boolean;
}

/**
 * Talks to the Keycloak Admin REST API with the backoffice-service account
 * (realm-management: manage-users, view-users, query-users). Keycloak 26.8+ also requires
 * the kc-admin-api client scope on that client, which adds the Admin API audience.
 */
@Injectable()
export class KeycloakAdminService {
  private readonly log = new Logger(KeycloakAdminService.name);
  private readonly base = `${config.KEYCLOAK_INTERNAL_URL}/admin/realms/${config.KEYCLOAK_REALM}`;
  private token?: { value: string; expiresAt: number };

  private async serviceToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 15_000) return this.token.value;
    const res = await fetch(`${config.KEYCLOAK_INTERNAL_URL}/realms/${config.KEYCLOAK_REALM}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: config.KEYCLOAK_SERVICE_CLIENT_ID,
        client_secret: config.KEYCLOAK_SERVICE_CLIENT_SECRET,
      }),
    });
    if (!res.ok) throw new KeycloakError(res.status, await res.text());
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return this.token.value;
  }

  private async request(path: string, init: RequestInit = {}, okStatuses: number[] = [], retried = false): Promise<Response> {
    const res = await fetch(`${this.base}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${await this.serviceToken()}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
    if (res.status === 401 && !retried) {
      // Token revoked, keys rotated or client scopes changed: fetch a fresh token once.
      this.token = undefined;
      return this.request(path, init, okStatuses, true);
    }
    if (!res.ok && !okStatuses.includes(res.status)) {
      const text = await res.text();
      this.log.warn(`Keycloak ${init.method ?? 'GET'} ${path} -> ${res.status}: ${text}`);
      throw new KeycloakError(res.status, text);
    }
    return res;
  }

  async findByEmail(email: string): Promise<KcUser | null> {
    const res = await this.request(`/users?email=${encodeURIComponent(email)}&exact=true`);
    const users = (await res.json()) as KcUser[];
    return users[0] ?? null;
  }

  /** Creates the login account; returns the Keycloak user id. Re-uses an existing account with the same email. */
  async createUser(u: { email: string; firstName: string; lastName: string }): Promise<string> {
    const res = await this.request(
      '/users',
      {
        method: 'POST',
        body: JSON.stringify({
          username: u.email,
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          enabled: true,
          emailVerified: false,
          requiredActions: ['VERIFY_EMAIL', 'UPDATE_PASSWORD'],
        }),
      },
      [409],
    );
    if (res.status === 409) {
      const existing = await this.findByEmail(u.email);
      if (existing) return existing.id;
      throw new KeycloakError(409, 'user exists but could not be found');
    }
    const location = res.headers.get('location') ?? '';
    const id = location.split('/').pop();
    if (!id) throw new KeycloakError(500, 'no user id returned');
    return id;
  }

  async updateProfile(id: string, u: { firstName: string; lastName: string }) {
    await this.request(`/users/${id}`, { method: 'PUT', body: JSON.stringify(u) });
  }

  async setEnabled(id: string, enabled: boolean) {
    await this.request(`/users/${id}`, { method: 'PUT', body: JSON.stringify({ enabled }) });
  }

  /** Emails the user a Keycloak link to complete the listed actions (set password, verify email). */
  async sendActionsEmail(id: string, actions: ('UPDATE_PASSWORD' | 'VERIFY_EMAIL')[], lifespanSeconds = 72 * 3600, origin = currentOrigin(config.ADMIN_URL)) {
    const params = new URLSearchParams({
      client_id: config.KEYCLOAK_CLIENT_ID,
      redirect_uri: `${origin}/login`,
      lifespan: String(lifespanSeconds),
    });
    await this.request(`/users/${id}/execute-actions-email?${params}`, { method: 'PUT', body: JSON.stringify(actions) });
  }

  async logoutAllSessions(id: string) {
    await this.request(`/users/${id}/logout`, { method: 'POST' });
  }

  async deleteUser(id: string) {
    await this.request(`/users/${id}`, { method: 'DELETE' }, [404]);
  }
}

@Global()
@Module({ providers: [KeycloakAdminService], exports: [KeycloakAdminService] })
export class KeycloakModule {}
