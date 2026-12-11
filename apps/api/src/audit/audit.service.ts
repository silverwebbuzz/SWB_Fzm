import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { pageArgs, PageQuery } from '../common/pagination';
import { currentContext, requireTenantId } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEvent {
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  before?: unknown;
  after?: unknown;
  actor?: { id: string; email: string };
}

export class AuditQuery extends PageQuery {
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  from?: string;
  to?: string;
}

const json = (v: unknown) => (v === undefined || v === null ? Prisma.DbNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));

/** Append-only audit trail: who did what, when, from where, with before/after values. */
@Injectable()
export class AuditService {
  private readonly log = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(e: AuditEvent): Promise<void> {
    const ctx = currentContext();
    const actor = e.actor ?? ctx?.actor;
    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId: requireTenantId(),
          action: e.action,
          entityType: e.entityType,
          entityId: e.entityId,
          summary: e.summary.slice(0, 500),
          before: json(e.before),
          after: json(e.after),
          actorId: actor?.id,
          actorEmail: actor?.email,
          ip: ctx?.ip,
          userAgent: ctx?.userAgent,
          requestId: ctx?.requestId,
        },
      });
    } catch (err) {
      // Never let an audit write break the user's action, but make it loud.
      this.log.error(`Audit write failed for ${e.action}: ${(err as Error).message}`);
    }
  }

  async list(q: AuditQuery) {
    const where: Prisma.AuditLogWhereInput = {
      action: q.action || undefined,
      entityType: q.entityType || undefined,
      entityId: q.entityId || undefined,
      actorId: q.actorId || undefined,
      at: q.from || q.to ? { gte: q.from ? new Date(q.from) : undefined, lte: q.to ? new Date(q.to) : undefined } : undefined,
      OR: q.search
        ? [{ summary: { contains: q.search, mode: 'insensitive' } }, { actorEmail: { contains: q.search, mode: 'insensitive' } }]
        : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({ where, orderBy: { at: 'desc' }, ...pageArgs(q) }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items: rows.map((r) => ({ ...r, id: r.id.toString() })), total, page: q.page, pageSize: q.pageSize };
  }

  async facets() {
    const [actions, entityTypes] = await Promise.all([
      this.prisma.auditLog.findMany({ distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } }),
      this.prisma.auditLog.findMany({ distinct: ['entityType'], select: { entityType: true }, orderBy: { entityType: 'asc' } }),
    ]);
    return { actions: actions.map((a) => a.action), entityTypes: entityTypes.map((e) => e.entityType) };
  }
}
