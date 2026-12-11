import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { config } from '../config/config';

export const REDIS = Symbol('REDIS');
export const InjectRedis = () => Inject(REDIS);

class RedisShutdown implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}
  async onApplicationShutdown() {
    await this.redis.quit();
  }
}

@Global()
@Module({
  providers: [{ provide: REDIS, useFactory: () => new Redis(config.REDIS_URL, { maxRetriesPerRequest: 3 }) }, RedisShutdown],
  exports: [REDIS],
})
export class RedisModule {}

/** BullMQ wants host/port, not a URL. */
export function redisConnection() {
  const u = new URL(config.REDIS_URL);
  return { host: u.hostname, port: Number(u.port || 6379), password: u.password || undefined };
}
