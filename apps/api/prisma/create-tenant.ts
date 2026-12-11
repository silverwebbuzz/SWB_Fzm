/*
 * Adds a free zone to the platform.
 *   pnpm tenant:create --code zone2 --name "Zone Two Free Zone" --domain backoffice.zone2.ae --admin admin@zone2.ae
 * Creates the tenant with starter roles, master data, queues and templates, and its first super admin.
 * The admin gets a Keycloak account and an email to verify their address and set a password.
 */
import { PrismaClient } from '@prisma/client';
import { KeycloakAdminService } from '../src/keycloak/keycloak-admin.service';
import { TenantsService } from '../src/tenants/tenants';
import { setupTenant } from './tenant-setup';

function arg(name: string, multiple = false): string[] {
  const out: string[] = [];
  const argv = process.argv.slice(2);
  argv.forEach((a, i) => { if (a === `--${name}` && argv[i + 1]) out.push(argv[i + 1]); });
  if (!multiple && out.length > 1) throw new Error(`--${name} given twice`);
  return out;
}

async function main() {
  const [code] = arg('code');
  const [name] = arg('name');
  const [nameAr] = arg('name-ar');
  const domains = arg('domain', true);
  const [adminEmail] = arg('admin');
  if (!code || !/^[a-z][a-z0-9-]{1,30}$/.test(code) || !name || !domains.length || !adminEmail) {
    console.error('Usage: pnpm tenant:create --code <code> --name "<name>" [--name-ar "<arabic name>"] --domain <host> [--domain <host> …] --admin <email> [--no-example]');
    process.exit(2);
  }
  const prisma = new PrismaClient();
  try {
    const taken = await prisma.tenant.findMany({ where: { domains: { hasSome: domains.map((d) => d.toLowerCase()) }, code: { not: code } }, select: { code: true } });
    if (taken.length) throw new Error(`Domain already used by tenant ${taken.map((t) => t.code).join(', ')}`);
    const { tenant, admin } = await setupTenant(prisma, { code, name, nameAr, domains, adminEmail, example: !process.argv.includes('--no-example') });

    const kc = new KeycloakAdminService();
    const origin = TenantsService.originOf(tenant);
    let kcId = (await kc.findByEmail(admin.email))?.id;
    if (kcId) {
      // One sign-in account belongs to one tenant: the staff record keeps the Keycloak id unique.
      const linked = await prisma.staffUser.findFirst({ where: { keycloakId: kcId } });
      if (linked && linked.id !== admin.id) throw new Error(`${admin.email} already signs in to another tenant; use a different admin email`);
      if (!linked) await prisma.staffUser.update({ where: { id: admin.id }, data: { keycloakId: kcId } });
    } else {
      kcId = await kc.createUser({ email: admin.email, firstName: admin.firstName, lastName: admin.lastName });
      await prisma.staffUser.update({ where: { id: admin.id }, data: { keycloakId: kcId, status: 'INVITED' } });
    }
    const fresh = await prisma.staffUser.findUniqueOrThrow({ where: { id: admin.id } });
    if (fresh.status === 'INVITED') {
      try {
        await kc.sendActionsEmail(kcId, ['VERIFY_EMAIL', 'UPDATE_PASSWORD'], 72 * 3600, origin);
        console.log(`Invitation sent to ${admin.email}.`);
      } catch {
        console.error(
          `\nTenant created, but Keycloak refused the invitation link for ${origin}.\n` +
          `In the Keycloak admin console (realm "staff", client "backoffice") add:\n` +
          `  Valid redirect URIs:            ${origin}/*\n` +
          `  Valid post logout redirect URIs: ${origin}/*\n` +
          `  Web origins:                    ${origin}\n` +
          `then run this command again to resend the invitation.`,
        );
        process.exitCode = 1;
        return;
      }
    } else console.log(`${admin.email} has already signed in.`);
    console.log(`Tenant ${tenant.code} ready on ${tenant.domains.join(', ')}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error((e as Error).message); process.exit(1); });
