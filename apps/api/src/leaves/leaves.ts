import { requireTenantId } from '../common/request-context';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { LeaveType, Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser, RequirePermissions } from '../common/decorators';
import { pageArgs, PageQuery } from '../common/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

class LeaveQuery extends PageQuery {
  @IsOptional() @IsUUID() userId?: string;
  /** Leave overlapping this date range. */
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

class CreateLeaveDto {
  @IsUUID() userId: string;
  @IsEnum(LeaveType) type: LeaveType;
  @IsDateString({ strict: true }) startDate: string;
  @IsDateString({ strict: true }) endDate: string;
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) @IsString() @MaxLength(300) note?: string;
}

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class LeavesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notifications: NotificationsService) {}

  async list(q: LeaveQuery) {
    const where: Prisma.LeaveWhereInput = {
      userId: q.userId,
      endDate: q.from ? { gte: day(q.from) } : undefined,
      startDate: q.to ? { lte: day(q.to) } : undefined,
      user: q.search
        ? { OR: [{ firstName: { contains: q.search, mode: 'insensitive' } }, { lastName: { contains: q.search, mode: 'insensitive' } }, { email: { contains: q.search, mode: 'insensitive' } }] }
        : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.leave.findMany({ where, include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } }, orderBy: { startDate: 'desc' }, ...pageArgs(q) }),
      this.prisma.leave.count({ where }),
    ]);
    return { items: rows.map((l) => ({ ...l, startDate: ymd(l.startDate), endDate: ymd(l.endDate) })), total, page: q.page, pageSize: q.pageSize };
  }

  async create(dto: CreateLeaveDto, actorId: string) {
    const start = day(dto.startDate);
    const end = day(dto.endDate);
    if (end < start) throw new BadRequestException('End date must be on or after the start date');
    const user = await this.prisma.staffUser.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('User not found');
    const overlap = await this.prisma.leave.findFirst({ where: { userId: dto.userId, startDate: { lte: end }, endDate: { gte: start } } });
    if (overlap) throw new BadRequestException(`Overlaps existing leave ${ymd(overlap.startDate)} to ${ymd(overlap.endDate)}`);

    const leave = await this.prisma.leave.create({ data: { tenantId: requireTenantId(), userId: dto.userId, type: dto.type, startDate: start, endDate: end, note: dto.note, createdById: actorId } });
    const range = `${ymd(start)} to ${ymd(end)}`;
    await this.audit.record({ action: 'leave.created', entityType: 'Leave', entityId: leave.id, summary: `Leave for ${user.email}: ${range}`, after: { ...dto } });
    if (dto.userId !== actorId) {
      await this.notifications.notify(dto.userId, { type: 'leave_recorded', title: 'Leave recorded', body: `${dto.type.replace('_', ' ').toLowerCase()} leave from ${range}. You won't be given tasks on these days.`, link: '/profile' });
    }
    return { ...leave, startDate: ymd(leave.startDate), endDate: ymd(leave.endDate) };
  }

  async remove(id: string) {
    const leave = await this.prisma.leave.findUnique({ where: { id }, include: { user: true } });
    if (!leave) throw new NotFoundException('Leave not found');
    await this.prisma.leave.delete({ where: { id } });
    await this.audit.record({
      action: 'leave.deleted', entityType: 'Leave', entityId: id, summary: `Removed leave for ${leave.user.email}`,
      before: { type: leave.type, startDate: ymd(leave.startDate), endDate: ymd(leave.endDate) },
    });
  }
}

@Controller('leaves')
export class LeavesController {
  constructor(private readonly leaves: LeavesService) {}

  @Get()
  @RequirePermissions('leaves.view')
  list(@Query() q: LeaveQuery) {
    return this.leaves.list(q);
  }

  @Post()
  @RequirePermissions('leaves.manage')
  create(@Body() dto: CreateLeaveDto, @CurrentUser() actor: AuthUser) {
    return this.leaves.create(dto, actor.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('leaves.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.leaves.remove(id);
  }
}

@Module({ controllers: [LeavesController], providers: [LeavesService] })
export class LeavesModule {}
