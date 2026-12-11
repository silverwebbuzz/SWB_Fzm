/* Idempotent seed: permission catalogue and the default tenant with its starter configuration. */
import { PrismaClient } from '@prisma/client';
import { setupTenant } from './tenant-setup';

const prisma = new PrismaClient();

async function main() {
  const { tenant, admin } = await setupTenant(prisma, {
    // Same id as the Phase 2 migration, which moved Phase 1 data into this tenant.
    id: '00000000-0000-4000-8000-000000000001',
    code: process.env.DEFAULT_TENANT_CODE || 'swb',
    name: process.env.DEFAULT_TENANT_NAME || 'SWB Free Zone',
    domains: (process.env.DEFAULT_TENANT_DOMAINS || 'localhost,127.0.0.1').split(',').map((d) => d.trim()).filter(Boolean),
    adminEmail: process.env.BOOTSTRAP_ADMIN_EMAIL ?? 'admin@swb.local',
    example: process.env.SEED_EXAMPLE_SERVICE !== 'false',
    syncDomains: !!process.env.DEFAULT_TENANT_DOMAINS,
  });
  console.log(`Seed complete: tenant ${tenant.code} (${tenant.domains.join(', ')}), admin ${admin.email}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
