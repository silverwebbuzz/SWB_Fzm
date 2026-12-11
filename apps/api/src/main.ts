import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { requestContextMiddleware } from './common/request-context';
import { config } from './config/config';
import { TenantsService } from './tenants/tenants';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // The admin app proxies /api to us, so trust one proxy hop for client IPs in the audit log.
  app.set('trust proxy', 1);
  app.setGlobalPrefix('api');
  // CSV imports of large master lists arrive as JSON.
  app.useBodyParser('json', { limit: '20mb' });
  app.use(helmet());
  app.use(cookieParser());
  app.use(requestContextMiddleware);
  app.use(app.get(TenantsService).middleware());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  await app.listen(config.PORT, '0.0.0.0');
  Logger.log(`API listening on :${config.PORT} (admin at ${config.ADMIN_URL})`, 'Bootstrap');
}

void bootstrap();
