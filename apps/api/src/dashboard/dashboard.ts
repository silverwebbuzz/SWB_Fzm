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
    const [byStatus, onLeaveToday, roles, auditToday, recent, requestsByStatus, openTasks, unassigned, overdue, onHold] = await Promise.all([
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
    ]);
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
        tasks: { open: openTasks, unassigned, overdue, onHold },
      },
    };
  }
}

@Module({ controllers: [DashboardController] })
export class DashboardModule {}
