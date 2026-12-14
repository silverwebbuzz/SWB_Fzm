import { BullModule } from '@nestjs/bullmq';
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Prisma, RequestStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsObject, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { AuthUser, CurrentUser, RequirePermissions } from '../common/decorators';
import { pageArgs, PageQuery } from '../common/pagination';
import { FilesModule } from '../files/files';
import { requireTenantId } from '../common/request-context';
import { FormSchema, withChecklist } from '../forms/schema';
import { PrismaService } from '../prisma/prisma.service';
import { ProcessDefinition } from '../processes/definition';
import { ProcessesController, ProcessesService, QueuesController, QueuesService } from '../processes/processes';
import { TemplatesModule } from '../templates/templates';
import { TenantsModule } from '../tenants/tenants';
import { RequestContextBuilder } from './context';
import { staffRequester, stageOf, WORKFLOW_QUEUE, WorkflowEngine } from './engine';
import { WorkflowHooks } from './hooks';
import { ServicesController, ServicesService } from './services';
import { WorkflowProcessor } from './workflow.processor';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const bool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

class RequestQuery extends PageQuery {
  @IsOptional() @IsEnum(RequestStatus) status?: RequestStatus;
  @IsOptional() @IsUUID() serviceId?: string;
  @IsOptional() @Transform(bool) @IsBoolean() mine?: boolean;
}

class CreateRequestDto {
  @IsUUID() serviceId: string;
  @Transform(trim) @IsString() @Length(2, 160) applicantName: string;
  @IsOptional() @ValidateIf((_, v) => v !== '') @Transform(trim) @IsEmail() applicantEmail?: string;
}

class DataDto {
  @IsObject() data: Record<string, unknown>;
}

class NoteDto {
  @Transform(trim) @IsString() @Length(2, 2000) body: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsUUID() subcategoryId?: string;
}

class CancelDto {
  @Transform(trim) @IsString() @Length(3, 500) reason: string;
}

class ReasonDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) reason?: string;
}

class FastTrackDto extends ReasonDto {
  @IsBoolean() on: boolean;
}

class ReopenDto extends ReasonDto {
  @IsString() @MaxLength(60) stageKey: string;
}

class UpdateDataDto extends ReasonDto {
  @IsObject() data: Record<string, unknown>;
}

class DeferDto {
  @ValidateIf((_, v) => v !== null) @IsDateString() until: string | null;
}

class DecisionDto {
  @IsBoolean() accept: boolean;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}

type TaskView = 'mine' | 'team' | 'unassigned' | 'future' | 'on_hold' | 'closed';

class TaskQuery extends PageQuery {
  @IsIn(['mine', 'team', 'unassigned', 'future', 'on_hold', 'closed']) view: TaskView = 'mine';
  @IsOptional() @IsUUID() queueId?: string;
}

class CompleteDto {
  @IsString() @MaxLength(40) action: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) comment?: string;
  @IsOptional() @IsObject() data?: Record<string, unknown>;
  @IsOptional() @IsArray() @ArrayMaxSize(150) @IsString({ each: true }) returnedFields?: string[];
}

class AssignDto {
  @ValidateIf((_, v) => v !== null) @IsUUID() userId: string | null;
}

const taskInclude = {
  request: { select: { id: true, number: true, applicantName: true, status: true, fastTrack: true, cancelRequestedAt: true, service: { select: { id: true, name: true } } } },
  queue: { select: { id: true, name: true } },
  assignee: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.TaskInclude;

/** Read side of requests and tasks: lists, the request page and access rules. */
@Injectable()
export class WorkQueries {
  constructor(private readonly prisma: PrismaService, private readonly engine: WorkflowEngine) {}

  async listRequests(q: RequestQuery, user: AuthUser) {
    const seeAll = user.permissions.includes('requests.view');
    if (!seeAll && !user.permissions.includes('requests.create')) throw new ForbiddenException('You cannot see requests');
    const where: Prisma.RequestWhereInput = {
      status: q.status, serviceId: q.serviceId,
      createdById: q.mine || !seeAll ? user.id : undefined,
      OR: q.search
        ? [{ number: { contains: q.search, mode: 'insensitive' } }, { applicantName: { contains: q.search, mode: 'insensitive' } }, { applicantEmail: { contains: q.search, mode: 'insensitive' } }]
        : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.request.findMany({
        where, orderBy: { createdAt: 'desc' }, ...pageArgs(q),
        select: {
          id: true, number: true, status: true, stageKey: true, applicantName: true, applicantEmail: true, submittedAt: true, closedAt: true, createdAt: true, fastTrack: true, cancelRequestedAt: true, source: true,
          service: { select: { id: true, name: true, category: true } }, processVersion: { select: { definition: true } },
          tasks: { where: { status: { in: ['OPEN', 'ON_HOLD'] } }, select: { assignee: { select: { firstName: true, lastName: true } }, breachedAt: true } },
        },
      }),
      this.prisma.request.count({ where }),
    ]);
    return {
      items: rows.map(({ processVersion, tasks, ...r }) => ({
        ...r,
        stageName: stageOf(processVersion.definition as unknown as ProcessDefinition, r.stageKey)?.name ?? null,
        assignees: [...new Set(tasks.filter((t) => t.assignee).map((t) => `${t.assignee!.firstName} ${t.assignee!.lastName}`))],
        overdue: tasks.some((t) => t.breachedAt),
      })),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  /** Staff may open a request if they can see all requests, raised it, or have work on it. */
  async assertCanView(requestId: string, user: AuthUser) {
    if (user.permissions.includes('requests.view')) return;
    const r = await this.prisma.request.findUnique({ where: { id: requestId }, select: { createdById: true } });
    if (!r) throw new NotFoundException('Request not found');
    if (r.createdById === user.id) return;
    if (user.permissions.includes('tasks.work') || user.permissions.includes('tasks.manage')) {
      const queues = await this.engine.myQueueIds(user);
      const hasWork = await this.prisma.task.count({ where: { requestId, OR: [{ assigneeId: user.id }, { completedById: user.id }, { queueId: { in: queues } }] } });
      if (hasWork || user.permissions.includes('tasks.manage')) return;
    }
    throw new ForbiddenException('You cannot open this request');
  }

  async getRequest(id: string, user: AuthUser) {
    await this.assertCanView(id, user);
    const r = await this.prisma.request.findUnique({
      where: { id },
      include: {
        service: { select: { id: true, code: true, name: true, category: true, active: true } },
        formVersion: { select: { id: true, version: true, schema: true, form: { select: { id: true, name: true } } } },
        processVersion: { select: { id: true, version: true, definition: true, process: { select: { id: true, name: true } } } },
        tasks: { include: { queue: { select: { id: true, name: true } }, assignee: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { createdAt: 'asc' } },
        documents: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!r) throw new NotFoundException('Request not found');
    const def = r.processVersion.definition as unknown as ProcessDefinition;
    const stage = stageOf(def, r.stageKey);
    const hidden = new Set(stage?.type === 'WORK' ? stage.hiddenFields ?? [] : []);
    const data = Object.fromEntries(Object.entries(r.data as Record<string, unknown>).filter(([k]) => !hidden.has(k)));
    const completedBy = await this.prisma.staffUser.findMany({ where: { id: { in: r.tasks.map((t) => t.completedById).filter((x): x is string => !!x) } }, select: { id: true, firstName: true, lastName: true } });

    const tasks = r.tasks.map((t) => {
      const tpl = stageOf(def, t.stageKey)?.tasks.find((x) => x.key === t.templateKey);
      const by = completedBy.find((u) => u.id === t.completedById);
      return {
        ...t, stageName: stageOf(def, t.stageKey)?.name ?? t.stageKey, instructions: tpl?.instructions ?? null,
        actions: (tpl?.actions ?? []).map((a) => ({ key: a.key, label: a.label, style: a.style ?? (a.to && stageOf(def, a.to)?.outcome === 'REJECTED' ? 'danger' : 'default'), requiresComment: !!a.requiresComment, returnToApplicant: !!a.returnToApplicant, to: a.to ?? null })),
        completedBy: by ? { id: by.id, firstName: by.firstName, lastName: by.lastName } : null,
      };
    });
    const myTask = tasks.find((t) => t.status === 'OPEN' && t.stageKey === r.stageKey && (t.assigneeId === user.id || (user.permissions.includes('tasks.manage') && t.assigneeId)));
    const myQueues = await this.engine.myQueueIds(user);
    const closed = ['COMPLETED', 'REJECTED', 'CANCELLED'].includes(r.status);
    const canAct = user.permissions.includes('requests.create') && (r.createdById === user.id || user.permissions.includes('requests.view'));
    return {
      id: r.id, number: r.number, status: r.status, stageKey: r.stageKey, data, returnedFields: r.returnedFields,
      applicantName: r.applicantName, applicantEmail: r.applicantEmail, createdById: r.createdById,
      source: r.source, companyId: r.companyId, fastTrack: r.fastTrack, cancelRequestedAt: r.cancelRequestedAt, cancelReason: r.cancelReason,
      submittedAt: r.submittedAt, closedAt: r.closedAt, createdAt: r.createdAt,
      service: r.service,
      form: r.formVersion || r.checklist
        ? {
            id: r.formVersion?.form.id ?? null, name: r.formVersion?.form.name ?? null, versionId: r.formVersion?.id ?? null, version: r.formVersion?.version ?? null,
            schema: withChecklist(r.formVersion?.schema as unknown as FormSchema, r.checklist),
          }
        : null,
      checklist: (r.checklist as unknown[] | null) ?? [],
      process: {
        id: r.processVersion.process.id, name: r.processVersion.process.name, versionId: r.processVersion.id, version: r.processVersion.version,
        stages: def.stages.map((s) => ({ key: s.key, name: s.name, type: s.type, outcome: s.outcome ?? null, customerLabel: s.customerLabel ?? null })),
      },
      stage: stage ? { key: stage.key, name: stage.name, type: stage.type, customerLabel: stage.customerLabel ?? null, hiddenFields: [...hidden], editableFields: stage.editableFields ?? [] } : null,
      tasks,
      documents: r.documents,
      myTaskId: myTask?.id ?? null,
      can: {
        editDraft: r.status === 'DRAFT' && canAct,
        resubmit: r.status === 'NEED_MORE_INFO' && canAct,
        cancel: !closed && r.status !== 'DRAFT' && user.permissions.includes('requests.cancel'),
        deleteDraft: r.status === 'DRAFT' && canAct,
        claim: tasks.filter((t) => t.status === 'OPEN' && !t.assigneeId && (user.permissions.includes('tasks.manage') || (t.queueId && myQueues.includes(t.queueId)))).map((t) => t.id),
        reassign: user.permissions.includes('tasks.manage'),
      },
    };
  }

  /** Internal note on a request (Note Management categories). Staff only; never shown to the applicant. */
  async addNote(id: string, dto: NoteDto, user: AuthUser) {
    await this.assertCanView(id, user);
    if (!['requests.view', 'tasks.work', 'tasks.manage'].some((p) => user.permissions.includes(p))) throw new ForbiddenException('You cannot add notes');
    const [cat, sub] = await Promise.all([
      dto.categoryId ? this.prisma.masterItem.findFirst({ where: { id: dto.categoryId, typeKey: 'note_category' } }) : null,
      dto.subcategoryId ? this.prisma.masterItem.findFirst({ where: { id: dto.subcategoryId, typeKey: 'note_subcategory' } }) : null,
    ]);
    if (dto.categoryId && !cat) throw new BadRequestException('Choose a note category from the list');
    if (dto.subcategoryId && (!sub || (sub.attributes as { categoryId?: string }).categoryId !== dto.categoryId)) throw new BadRequestException('Choose a subcategory of the selected category');
    const name = `${user.firstName} ${user.lastName}`;
    const label = [cat?.name, sub?.name].filter(Boolean).join(' › ');
    const e = await this.prisma.requestEvent.create({
      data: {
        tenantId: requireTenantId(), requestId: id, type: 'note', summary: `${label ? `[${label}] ` : ''}${dto.body}`.slice(0, 500), actorId: user.id, actorName: name,
        data: { body: dto.body, categoryId: cat?.id, category: cat?.name, subcategoryId: sub?.id, subcategory: sub?.name },
      },
    });
    return { ...e, id: e.id.toString() };
  }

  /** Dashboard: counts, the open tasks the user can see and recent activity on their team's requests. */
  async overview(user: AuthUser) {
    const works = user.permissions.includes('tasks.work') || user.permissions.includes('tasks.manage');
    const seeAll = user.permissions.includes('requests.view') || user.permissions.includes('tasks.manage');
    if (!works && !seeAll) return { counts: null, openTasks: [], activity: [] };
    const scope = await this.taskScope(user);
    const [counts, openTasks] = await Promise.all([
      this.taskCounts(user),
      // Same rules as the task lists: tasks moved to later stay out, fast-tracked requests come first.
      works ? this.prisma.task.findMany({
        where: { status: 'OPEN', ...scope, AND: [{ OR: [{ deferredUntil: null }, { deferredUntil: { lte: new Date() } }] }] },
        include: taskInclude, orderBy: [{ request: { fastTrack: 'desc' } }, { dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }], take: 8,
      }) : [],
    ]);
    const where: Prisma.RequestEventWhereInput = { type: { notIn: ['task_created'] } };
    if (!seeAll) where.request = { tasks: { some: { OR: [{ assigneeId: user.id }, scope] } } };
    const activity = await this.prisma.requestEvent.findMany({
      where, orderBy: { at: 'desc' }, take: 8,
      select: { id: true, at: true, type: true, summary: true, actorName: true, request: { select: { id: true, number: true, applicantName: true } } },
    });
    return { counts, openTasks, activity: activity.map((a) => ({ ...a, id: a.id.toString() })) };
  }

  async events(id: string, user: AuthUser) {
    await this.assertCanView(id, user);
    const rows = await this.prisma.requestEvent.findMany({ where: { requestId: id }, orderBy: { at: 'desc' }, take: 500 });
    return rows.map((e) => ({ ...e, id: e.id.toString() }));
  }

  private async taskScope(user: AuthUser): Promise<Prisma.TaskWhereInput> {
    if (user.permissions.includes('tasks.manage')) return {};
    return { queueId: { in: await this.engine.myQueueIds(user) } };
  }

  async listTasks(q: TaskQuery, user: AuthUser) {
    const scope = await this.taskScope(user);
    const now = new Date();
    const due: Prisma.TaskWhereInput = { OR: [{ deferredUntil: null }, { deferredUntil: { lte: now } }] };
    const views: Record<TaskView, Prisma.TaskWhereInput> = {
      mine: { status: 'OPEN', assigneeId: user.id, ...due },
      team: { status: 'OPEN', ...scope, AND: [due] },
      unassigned: { status: 'OPEN', assigneeId: null, ...scope, AND: [due] },
      future: { status: 'OPEN', deferredUntil: { gt: now }, OR: [{ assigneeId: user.id }, scope] },
      on_hold: { status: 'ON_HOLD', OR: [{ assigneeId: user.id }, scope] },
      closed: { status: 'COMPLETED', OR: [{ completedById: user.id }, scope] },
    };
    const where: Prisma.TaskWhereInput = {
      AND: [
        views[q.view],
        q.queueId ? { queueId: q.queueId } : {},
        q.search ? { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { request: { number: { contains: q.search, mode: 'insensitive' } } }, { request: { applicantName: { contains: q.search, mode: 'insensitive' } } }] } : {},
      ],
    };
    const orderBy: Prisma.TaskOrderByWithRelationInput[] = q.view === 'closed'
      ? [{ completedAt: 'desc' }]
      : q.view === 'future' ? [{ deferredUntil: 'asc' }] : [{ request: { fastTrack: 'desc' } }, { dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }];
    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({ where, include: taskInclude, orderBy, ...pageArgs(q) }),
      this.prisma.task.count({ where }),
    ]);
    return { items, total, page: q.page, pageSize: q.pageSize };
  }

  async taskCounts(user: AuthUser) {
    const scope = await this.taskScope(user);
    const now = new Date();
    const due: Prisma.TaskWhereInput = { OR: [{ deferredUntil: null }, { deferredUntil: { lte: now } }] };
    const [mine, team, unassigned, future, onHold, overdue] = await Promise.all([
      this.prisma.task.count({ where: { status: 'OPEN', assigneeId: user.id, ...due } }),
      this.prisma.task.count({ where: { status: 'OPEN', ...scope, AND: [due] } }),
      this.prisma.task.count({ where: { status: 'OPEN', assigneeId: null, ...scope, AND: [due] } }),
      this.prisma.task.count({ where: { status: 'OPEN', deferredUntil: { gt: now }, OR: [{ assigneeId: user.id }, scope] } }),
      this.prisma.task.count({ where: { status: 'ON_HOLD', OR: [{ assigneeId: user.id }, scope] } }),
      this.prisma.task.count({ where: { status: 'OPEN', assigneeId: user.id, dueAt: { lt: now } } }),
    ]);
    return { mine, team, unassigned, future, onHold, overdue };
  }

  /** The cancellation queue: customer requests to cancel, oldest first. */
  async cancellations(q: PageQuery) {
    const where: Prisma.RequestWhereInput = {
      cancelRequestedAt: { not: null }, status: { in: ['IN_PROGRESS', 'NEED_MORE_INFO'] },
      OR: q.search ? [{ number: { contains: q.search, mode: 'insensitive' } }, { applicantName: { contains: q.search, mode: 'insensitive' } }] : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.request.findMany({
        where, orderBy: { cancelRequestedAt: 'asc' }, ...pageArgs(q),
        select: {
          id: true, number: true, status: true, stageKey: true, applicantName: true, applicantEmail: true, submittedAt: true, cancelRequestedAt: true, cancelReason: true,
          service: { select: { id: true, name: true } }, company: { select: { id: true, name: true } }, processVersion: { select: { definition: true } },
        },
      }),
      this.prisma.request.count({ where }),
    ]);
    const invoices = await this.prisma.invoice.findMany({ where: { requestId: { in: rows.map((r) => r.id) }, status: { not: 'CANCELLED' } }, select: { requestId: true, number: true, status: true, total: true } });
    return {
      items: rows.map(({ processVersion, ...r }) => ({
        ...r, stageName: stageOf(processVersion.definition as unknown as ProcessDefinition, r.stageKey)?.name ?? null,
        invoices: invoices.filter((i) => i.requestId === r.id).map(({ requestId: _r, ...i }) => i),
      })),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  /** Staff who could take a task: members of its queue, with their open load and leave status. */
  async candidates(taskId: string) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId }, include: { queue: true } });
    if (!task) throw new NotFoundException('Task not found');
    const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z');
    const users = await this.prisma.staffUser.findMany({
      where: { status: 'ACTIVE', ...(task.queue?.roleIds.length ? { roles: { some: { roleId: { in: task.queue.roleIds } } } } : {}) },
      select: { id: true, firstName: true, lastName: true, availability: true, performsTasks: true, leaves: { where: { startDate: { lte: today }, endDate: { gte: today } }, select: { id: true } } },
      orderBy: { firstName: 'asc' },
    });
    const loads = await this.prisma.task.groupBy({ by: ['assigneeId'], where: { status: 'OPEN', assigneeId: { in: users.map((u) => u.id) } }, _count: true });
    return users.map(({ leaves, ...u }) => ({ ...u, onLeave: leaves.length > 0, openTasks: loads.find((l) => l.assigneeId === u.id)?._count ?? 0 }));
  }
}

@Controller('requests')
export class RequestsController {
  constructor(private readonly engine: WorkflowEngine, private readonly queries: WorkQueries) {}

  @Get()
  list(@Query() q: RequestQuery, @CurrentUser() user: AuthUser) {
    return this.queries.listRequests(q, user);
  }

  @Get('cancellations')
  @RequirePermissions('requests.cancel')
  cancellations(@Query() q: PageQuery) {
    return this.queries.cancellations(q);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.queries.getRequest(id, user);
  }

  @Get(':id/reopen-stages')
  @RequirePermissions('requests.update')
  reopenStages(@Param('id', ParseUUIDPipe) id: string) {
    return this.engine.reopenableStages(id);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  @RequirePermissions('requests.update')
  async reopen(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReopenDto, @CurrentUser() user: AuthUser) {
    await this.engine.reopenStage(id, dto.stageKey, dto.reason, user);
    return this.queries.getRequest(id, user);
  }

  @Post(':id/fast-track')
  @HttpCode(200)
  @RequirePermissions('requests.update')
  async fastTrack(@Param('id', ParseUUIDPipe) id: string, @Body() dto: FastTrackDto, @CurrentUser() user: AuthUser) {
    await this.engine.setFastTrack(id, dto.on, dto.reason, user);
    return this.queries.getRequest(id, user);
  }

  @Post(':id/answers')
  @HttpCode(200)
  @RequirePermissions('requests.update')
  async updateAnswers(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDataDto, @CurrentUser() user: AuthUser) {
    await this.engine.updateData(id, dto.data, dto.reason, user);
    return this.queries.getRequest(id, user);
  }

  @Post(':id/cancellation')
  @HttpCode(200)
  @RequirePermissions('requests.cancel')
  async decideCancellation(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto, @CurrentUser() user: AuthUser) {
    await this.engine.decideCancellation(id, dto.accept, dto.note, user);
    return this.queries.getRequest(id, user);
  }

  @Get(':id/events')
  events(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.queries.events(id, user);
  }

  @Post(':id/notes')
  addNote(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto, @CurrentUser() user: AuthUser) {
    return this.queries.addNote(id, dto, user);
  }

  @Post()
  @RequirePermissions('requests.create')
  create(@Body() dto: CreateRequestDto, @CurrentUser() user: AuthUser) {
    return this.engine.createDraft(dto, staffRequester(user));
  }

  @Put(':id/data')
  @RequirePermissions('requests.create')
  async saveDraft(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DataDto, @CurrentUser() user: AuthUser) {
    await this.queries.assertCanView(id, user);
    await this.engine.saveDraft(id, dto.data, staffRequester(user));
    return this.queries.getRequest(id, user);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermissions('requests.create')
  async submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.queries.assertCanView(id, user);
    await this.engine.submit(id, staffRequester(user));
    return this.queries.getRequest(id, user);
  }

  @Post(':id/resubmit')
  @HttpCode(200)
  @RequirePermissions('requests.create')
  async resubmit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DataDto, @CurrentUser() user: AuthUser) {
    await this.queries.assertCanView(id, user);
    await this.engine.resubmit(id, dto.data, staffRequester(user));
    return this.queries.getRequest(id, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('requests.cancel')
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto, @CurrentUser() user: AuthUser) {
    await this.engine.cancel(id, dto.reason, user);
    return this.queries.getRequest(id, user);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('requests.create')
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.queries.assertCanView(id, user);
    await this.engine.deleteDraft(id);
  }
}

@Controller('tasks')
export class TasksController {
  constructor(private readonly engine: WorkflowEngine, private readonly queries: WorkQueries) {}

  @Get()
  @RequirePermissions('tasks.work')
  list(@Query() q: TaskQuery, @CurrentUser() user: AuthUser) {
    return this.queries.listTasks(q, user);
  }

  @Get('counts')
  counts(@CurrentUser() user: AuthUser) {
    return this.queries.taskCounts(user);
  }

  @Get('overview')
  overview(@CurrentUser() user: AuthUser) {
    return this.queries.overview(user);
  }

  @Get(':id/candidates')
  @RequirePermissions('tasks.manage')
  candidates(@Param('id', ParseUUIDPipe) id: string) {
    return this.queries.candidates(id);
  }

  @Post(':id/claim')
  @HttpCode(204)
  @RequirePermissions('tasks.work')
  claim(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.engine.claim(id, user);
  }

  @Post(':id/assign')
  @HttpCode(204)
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto, @CurrentUser() user: AuthUser) {
    return this.engine.assign(id, dto.userId, user);
  }

  @Post(':id/hold')
  @HttpCode(204)
  hold(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() user: AuthUser) {
    return this.engine.holdTask(id, dto.reason, user);
  }

  @Post(':id/resume')
  @HttpCode(204)
  resume(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.engine.resumeTask(id, user);
  }

  @Post(':id/defer')
  @HttpCode(204)
  defer(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DeferDto, @CurrentUser() user: AuthUser) {
    return this.engine.deferTask(id, dto.until ? new Date(dto.until) : null, user);
  }

  @Post(':id/complete')
  @HttpCode(204)
  complete(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteDto, @CurrentUser() user: AuthUser) {
    return this.engine.complete(id, dto, user);
  }
}

@Module({
  imports: [BullModule.registerQueue({ name: WORKFLOW_QUEUE }), TenantsModule, TemplatesModule, FilesModule],
  controllers: [ProcessesController, QueuesController, ServicesController, RequestsController, TasksController],
  providers: [ProcessesService, QueuesService, ServicesService, WorkflowEngine, WorkQueries, RequestContextBuilder, WorkflowProcessor, WorkflowHooks],
  exports: [WorkQueries, WorkflowEngine, WorkflowHooks, RequestContextBuilder],
})
export class WorkflowModule {}

