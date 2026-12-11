import { requireTenantId } from './request-context';
import type { TenantTx } from '../prisma/prisma.service';

/** Next value of a per-tenant counter (request, invoice and licence numbers). Safe under concurrency. */
export async function nextCounter(tx: Pick<TenantTx, '$queryRaw'>, key: string): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "Counter" ("tenantId", "key", "value") VALUES (${requireTenantId()}::uuid, ${key}, 1)
    ON CONFLICT ("tenantId", "key") DO UPDATE SET "value" = "Counter"."value" + 1
    RETURNING "value"`;
  return rows[0].value;
}
