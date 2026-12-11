import { Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { randomBytes } from 'node:crypto';
import { config } from '../config/config';
import { InjectRedis } from '../redis/redis.module';

export const SESSION_COOKIE = 'swb_sid';
/** Customer portal sessions use their own cookie, so staff and customer sessions never mix (even on one host). */
export const CUSTOMER_SESSION_COOKIE = 'swb_csid';

export type SessionKind = 'staff' | 'customer';
const ABSOLUTE_MAX_MS = 24 * 3600 * 1000;

export interface SessionData {
  userId: string;
  tenantId: string;
  /** Missing on sessions created before Phase 3: those are staff sessions. */
  kind?: SessionKind;
  idToken?: string;
  createdAt: number;
}

/** Server-side sessions in Redis. The browser only holds an opaque, httpOnly session id. */
@Injectable()
export class SessionService {
  private readonly ttl = Math.round(config.SESSION_TTL_HOURS * 3600);

  constructor(@InjectRedis() private readonly redis: Redis) {}

  get ttlSeconds() {
    return this.ttl;
  }

  async create(userId: string, tenantId: string, idToken?: string, kind: SessionKind = 'staff'): Promise<string> {
    const sid = randomBytes(32).toString('base64url');
    const data: SessionData = { userId, tenantId, kind, idToken, createdAt: Date.now() };
    await this.redis
      .multi()
      .set(`sess:${sid}`, JSON.stringify(data), 'EX', this.ttl)
      .sadd(`user-sess:${userId}`, sid)
      .expire(`user-sess:${userId}`, 2 * 24 * 3600)
      .exec();
    return sid;
  }

  /** Reads a session and slides its idle timeout. Sessions also end 24h after login. */
  async get(sid: string): Promise<SessionData | null> {
    const raw = await this.redis.get(`sess:${sid}`);
    if (!raw) return null;
    const data = JSON.parse(raw) as SessionData;
    if (Date.now() - data.createdAt > ABSOLUTE_MAX_MS) {
      await this.destroy(sid);
      return null;
    }
    await this.redis.expire(`sess:${sid}`, this.ttl);
    return data;
  }

  async destroy(sid: string): Promise<SessionData | null> {
    const raw = await this.redis.get(`sess:${sid}`);
    await this.redis.del(`sess:${sid}`);
    if (!raw) return null;
    const data = JSON.parse(raw) as SessionData;
    await this.redis.srem(`user-sess:${data.userId}`, sid);
    return data;
  }

  /** Signs a user out everywhere (used when an account is deactivated). */
  async destroyAllForUser(userId: string): Promise<number> {
    const sids = await this.redis.smembers(`user-sess:${userId}`);
    if (sids.length) await this.redis.del(...sids.map((s) => `sess:${s}`));
    await this.redis.del(`user-sess:${userId}`);
    return sids.length;
  }
}
