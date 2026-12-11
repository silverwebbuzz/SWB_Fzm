import { Global, Module } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { tenantExtension } from './tenant-extension';

function createClient() {
  return new PrismaClient().$extends(tenantExtension);
}

type TenantScopedClient = ReturnType<typeof createClient>;

/** The client inside `prisma.$transaction(async (tx) => …)`; still tenant-scoped. */
export type TenantTx = Omit<TenantScopedClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;

/**
 * The database client used everywhere in the API. Queries on tenant-owned models are
 * scoped to the current tenant automatically (see tenant-extension.ts).
 */
// The interface gives the class the extended client's type; the constructor returns that client.
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface PrismaService extends TenantScopedClient {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class PrismaService {
  constructor() {
    const client = createClient();
    return Object.assign(client, { onModuleDestroy: () => client.$disconnect() }) as unknown as PrismaService;
  }
}

/** Unscoped client for platform-level work: tenant lookup by host name, seeds. Never use it for tenant data. */
export class PlatformPrisma extends PrismaClient {}

@Global()
@Module({ providers: [PrismaService, PlatformPrisma], exports: [PrismaService, PlatformPrisma] })
export class PrismaModule {}
