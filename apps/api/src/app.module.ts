import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuditModule } from './audit/audit.module';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';
import { DashboardModule } from './dashboard/dashboard';
import { FilesModule } from './files/files';
import { HealthModule } from './health/health';
import { KeycloakModule } from './keycloak/keycloak-admin.service';
import { LeavesModule } from './leaves/leaves';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.service';
import { redisConnection, RedisModule } from './redis/redis.module';
import { RolesModule } from './roles/roles.controller';
import { UsersModule } from './users/users.module';
import { FormsModule } from './forms/forms';
import { MastersModule } from './masters/masters.controller';
import { TemplatesModule } from './templates/templates';
import { TenantsModule } from './tenants/tenants';
import { WorkflowModule } from './workflow/requests';
import { RiskModule } from './risk/risk';
import { ConfigCoreModule } from './config-core/config-core';
import { BillingModule } from './billing/billing';
import { PortalModule } from './portal/portal';
import { CompaniesModule } from './companies/companies';

@Module({
  imports: [
    PrismaModule,
    RedisModule,
    BullModule.forRoot({ connection: redisConnection() }),
    AuditModule,
    AuthModule,
    KeycloakModule,
    NotificationsModule,
    UsersModule,
    RolesModule,
    LeavesModule,
    FilesModule,
    DashboardModule,
    HealthModule,
    TenantsModule,
    MastersModule,
    TemplatesModule,
    FormsModule,
    WorkflowModule,
    RiskModule,
    ConfigCoreModule,
    BillingModule,
    PortalModule,
    CompaniesModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
