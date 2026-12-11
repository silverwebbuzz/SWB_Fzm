import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { InjectRedis } from '../redis/redis.module';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService, @InjectRedis() private readonly redis: Redis) {}

  @Public()
  @Get()
  async check() {
    const result = { database: 'down', redis: 'down' };
    await this.prisma.$queryRaw`SELECT 1`.then(() => (result.database = 'up')).catch(() => undefined);
    await this.redis.ping().then(() => (result.redis = 'up')).catch(() => undefined);
    if (Object.values(result).some((v) => v !== 'up')) throw new ServiceUnavailableException(result);
    return { status: 'ok', ...result };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
