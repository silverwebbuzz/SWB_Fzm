import { Controller, Get, Module } from '@nestjs/common';
import { RequirePermissions } from '../common/decorators';
import { businessToday, startOfBusinessDay } from '../common/dates';
import { PrismaService } from '../prisma/prisma.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('summary')
  @RequirePermissions('dashboard.view')
  async summary() {
    const today = businessToday();
    const now = new Date();
    const [byStatus, onLeaveToday, roles, auditToday, recent, requestsByStatus, openTasks, unassigned, overdue, onHold, queues, perQueue, cancellations, fastTracked, future] = await Promise.all([
      this.prisma.staffUser.groupBy({ by: ['status'], _count: true }),
      this.prisma.leave.findMany({
        where: { startDate: { lte: today }, endDate: { gte: today } },
        include: { user: { select: { id: true, firstName: true, lastName: true } } },
        take: 20,
      }),
      this.prisma.role.count(),
      this.prisma.auditLog.count({ where: { at: { gte: startOfBusinessDay() } } }),
      this.prisma.auditLog.findMany({ orderBy: { at: 'desc' }, take: 8, select: { id: true, at: true, action: true, summary: true, actorEmail: true } }),
      this.prisma.request.groupBy({ by: ['status'], _count: true }),
      this.prisma.task.count({ where: { status: 'OPEN' } }),
      this.prisma.task.count({ where: { status: 'OPEN', assigneeId: null } }),
      this.prisma.task.count({ where: { status: 'OPEN', dueAt: { lt: new Date() } } }),
      this.prisma.task.count({ where: { status: 'ON_HOLD' } }),
      this.prisma.queue.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.task.groupBy({ by: ['queueId', 'status'], where: { status: { in: ['OPEN', 'ON_HOLD'] } }, _count: true }),
      this.prisma.request.count({ where: { cancelRequestedAt: { not: null }, status: { in: ['IN_PROGRESS', 'NEED_MORE_INFO'] } } }),
      this.prisma.request.count({ where: { fastTrack: true, status: { in: ['IN_PROGRESS', 'NEED_MORE_INFO'] } } }),
      this.prisma.task.count({ where: { status: 'OPEN', deferredUntil: { gt: now } } }),
    ]);
    const overdueByQueue = await this.prisma.task.groupBy({ by: ['queueId'], where: { status: 'OPEN', dueAt: { lt: now } }, _count: true });
    const unassignedByQueue = await this.prisma.task.groupBy({ by: ['queueId'], where: { status: 'OPEN', assigneeId: null }, _count: true });
    const n = (rows: { queueId: string | null; _count: number; status?: string }[], id: string, status?: string) => rows.filter((r) => r.queueId === id && (!status || r.status === status)).reduce((a, r) => a + r._count, 0);
    const req = (s: string) => requestsByStatus.find((b) => b.status === s)?._count ?? 0;
    const count = (s: string) => byStatus.find((b) => b.status === s)?._count ?? 0;
    return {
      staff: { active: count('ACTIVE'), invited: count('INVITED'), inactive: count('INACTIVE') },
      onLeaveToday: onLeaveToday.map((l) => ({ id: l.user.id, name: `${l.user.firstName} ${l.user.lastName}`, type: l.type })),
      roles,
      auditToday,
      recentActivity: recent.map((r) => ({ ...r, id: r.id.toString() })),
      work: {
        requests: { inProgress: req('IN_PROGRESS'), needMoreInfo: req('NEED_MORE_INFO'), completed: req('COMPLETED'), drafts: req('DRAFT') },
        tasks: { open: openTasks, unassigned, overdue, onHold, future },
        cancellationsPending: cancellations,
        fastTracked,
        // Team tasks: open work per queue, for leads to balance.
        queues: queues
          .map((q) => ({ id: q.id, name: q.name, open: n(perQueue, q.id, 'OPEN'), onHold: n(perQueue, q.id, 'ON_HOLD'), unassigned: n(unassignedByQueue, q.id), overdue: n(overdueByQueue, q.id) }))
          .filter((q) => q.open + q.onHold > 0),
      },
    };
  }
}

@Module({ controllers: [DashboardController] })
export class DashboardModule {}
