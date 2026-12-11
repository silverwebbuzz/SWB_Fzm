import { Prisma } from '@prisma/client';
import { currentContext } from '../common/request-context';

/**
 * Models that belong to a tenant. Every query on them is limited to the tenant in the
 * request context, and every create gets that tenant id. A query on one of these models
 * with no tenant in context throws instead of reading across tenants.
 *
 * Not covered, so handle them by hand:
 *  - nested creates (`create: { children: { create: [...] } }`): pass tenantId explicitly;
 *    the column is required, so forgetting it fails loudly rather than leaking;
 *  - $queryRaw / $executeRaw: add the tenant condition yourself.
 */
export const TENANT_MODELS = new Set<string>([
  'StaffUser', 'Role', 'Leave', 'AuditLog', 'FileObject', 'Notification',
  'MasterType', 'MasterItem', 'Template', 'Form', 'FormVersion', 'Service',
  'Queue', 'Process', 'ProcessVersion', 'Request', 'Task', 'RequestEvent', 'GeneratedDocument', 'Counter',
  'DocumentGroup', 'CustomFieldSet', 'RiskConfig',
  'CustomerUser', 'Company', 'CompanyPerson', 'CompanyActivity', 'CompanyUser', 'FormationApplication', 'Invoice', 'Payment',
]);

const WHERE_OPS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy',
  'update', 'updateMany', 'updateManyAndReturn', 'delete', 'deleteMany',
]);

export class TenantContextError extends Error {}

type Args = Record<string, unknown> & { where?: object; data?: unknown; create?: object };

export function scopeArgs(model: string, operation: string, args: Args, tenantId: string | undefined): Args {
  if (!TENANT_MODELS.has(model)) return args;
  if (!tenantId) throw new TenantContextError(`${model}.${operation} needs a tenant, but none is set`);
  const out: Args = { ...args };
  if (WHERE_OPS.has(operation)) out.where = { ...(args.where ?? {}), tenantId };
  if (operation === 'create') out.data = { ...(args.data as object), tenantId };
  if (operation === 'createMany' || operation === 'createManyAndReturn') {
    const rows = Array.isArray(args.data) ? args.data : [args.data];
    out.data = rows.map((r) => ({ ...(r as object), tenantId }));
  }
  if (operation === 'upsert') {
    out.where = { ...(args.where ?? {}), tenantId };
    out.create = { ...(args.create ?? {}), tenantId };
  }
  return out;
}

export const tenantExtension = Prisma.defineExtension({
  name: 'tenant-scope',
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        return query(scopeArgs(model, operation, args as Args, currentContext()?.tenantId));
      },
    },
  },
});
