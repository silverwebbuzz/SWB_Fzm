import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsObject, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../common/decorators';
import { pageArgs, PageQuery } from '../common/pagination';
import { requireTenantId } from '../common/request-context';
import { definitionErrors } from '../forms/forms';
import { PrismaService } from '../prisma/prisma.service';
import { WorkflowHooks } from '../workflow/hooks';
import { checkDefinition, definitionSchema, EMPTY_PROCESS, ProcessDefinition, referencesOf } from './definition';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const CODE = /^[a-z][a-z0-9_]{2,59}$/;

class ProcessDto {
  @Transform(trim) @Matches(CODE, { message: 'code must be 3-60 lowercase letters, digits or underscores' }) code: string;
  @Transform(trim) @IsString() @Length(2, 120) name: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) description?: string;
}

class UpdateProcessDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) description?: string;
}

class DefinitionDto {
  @IsObject() definition: Record<string, unknown>;
}

class QueueDto {
  @Transform(trim) @Matches(/^[a-z][a-z0-9_]{1,59}$/, { message: 'code must be 2-60 lowercase letters, digits or underscores' }) code: string;
  @Transform(trim) @IsString() @Length(2, 80) name: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) description?: string;
  @IsArray() @ArrayMaxSize(50) @IsUUID('4', { each: true }) roleIds: string[];
}

class UpdateQueueDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 80) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) description?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('4', { each: true }) roleIds?: string[];
}

export interface DefinitionReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

@Injectable()
export class ProcessesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly hooks: WorkflowHooks) {}

  /** System steps a process can attach to stages and actions. */
  hookCatalog() {
    return this.hooks.list();
  }

  async list(q: PageQuery) {
    const where: Prisma.ProcessWhereInput = q.search ? { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search, mode: 'insensitive' } }] } : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.process.findMany({
        where, orderBy: { name: 'asc' }, ...pageArgs(q),
        include: { versions: { select: { version: true, status: true, definition: true }, orderBy: { version: 'desc' } }, _count: { select: { services: true } } },
      }),
      this.prisma.process.count({ where }),
    ]);
    return {
      items: rows.map(({ versions, _count, ...p }) => {
        const published = versions.find((v) => v.status === 'PUBLISHED');
        return {
          ...p, serviceCount: _count.services, published: published?.version ?? null, hasDraft: versions.some((v) => v.status === 'DRAFT'),
          stageCount: ((published ?? versions[0])?.definition as ProcessDefinition | undefined)?.stages?.length ?? 0,
        };
      }),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  async get(id: string) {
    const p = await this.prisma.process.findUnique({
      where: { id },
      include: { versions: { orderBy: { version: 'desc' } }, services: { select: { id: true, name: true, active: true } } },
    });
    if (!p) throw new NotFoundException('Process not found');
    return p;
  }

  async create(dto: ProcessDto) {
    if (await this.prisma.process.findFirst({ where: { code: dto.code } })) throw new ConflictException('A process with this code already exists');
    const tenantId = requireTenantId();
    const p = await this.prisma.process.create({
      data: {
        tenantId, code: dto.code, name: dto.name, description: dto.description || null,
        versions: { create: { tenantId, version: 1, status: 'DRAFT', definition: EMPTY_PROCESS as unknown as Prisma.InputJsonValue } },
      },
    });
    await this.audit.record({ action: 'process.created', entityType: 'Process', entityId: p.id, summary: `Created process ${p.name}`, after: dto });
    return this.get(p.id);
  }

  async update(id: string, dto: UpdateProcessDto) {
    await this.get(id);
    await this.prisma.process.update({ where: { id }, data: { name: dto.name, description: dto.description === undefined ? undefined : dto.description || null } });
    await this.audit.record({ action: 'process.updated', entityType: 'Process', entityId: id, summary: 'Updated process details', after: dto });
    return this.get(id);
  }

  async remove(id: string) {
    const p = await this.get(id);
    if (p.services.length) throw new BadRequestException(`Used by service: ${p.services.map((s) => s.name).join(', ')}`);
    if (await this.prisma.request.count({ where: { processVersion: { processId: id } } })) throw new BadRequestException('Requests ran on this process; it cannot be deleted');
    await this.prisma.process.delete({ where: { id } });
    await this.audit.record({ action: 'process.deleted', entityType: 'Process', entityId: id, summary: `Deleted process ${p.name}` });
  }

  /** Full check: structure, plus queues and templates that exist in this tenant. */
  async check(raw: unknown): Promise<DefinitionReport & { definition?: ProcessDefinition }> {
    const parsed = definitionSchema.safeParse(raw);
    if (!parsed.success) return { valid: false, errors: definitionErrors(parsed.error.issues), warnings: [] };
    const def = parsed.data;
    const { errors, warnings } = checkDefinition(def);
    const refs = referencesOf(def);
    const [queues, templates] = await Promise.all([
      this.prisma.queue.findMany({ where: { code: { in: refs.queues } }, select: { code: true, roleIds: true } }),
      this.prisma.template.findMany({ where: { code: { in: [...refs.documents, ...refs.emails, ...refs.whatsapp] } }, select: { code: true, channel: true, active: true } }),
    ]);
    for (const q of refs.queues) {
      const queue = queues.find((x) => x.code === q);
      if (!queue) errors.push(`Queue "${q}" does not exist`);
      else if (!queue.roleIds.length) warnings.push(`Queue "${q}" has no roles, so nobody can pick up its tasks`);
    }
    const checkTpl = (codes: string[], channel: string) => {
      for (const c of codes) {
        const t = templates.find((x) => x.code === c);
        if (!t) errors.push(`Template "${c}" does not exist`);
        else if (t.channel !== channel) errors.push(`Template "${c}" is a ${t.channel.toLowerCase()} template, not ${channel.toLowerCase()}`);
        else if (!t.active) warnings.push(`Template "${c}" is inactive and will be skipped`);
      }
    };
    checkTpl(refs.documents, 'DOCUMENT');
    checkTpl(refs.emails, 'EMAIL');
    checkTpl(refs.whatsapp, 'WHATSAPP');
    for (const [keys, where] of [[refs.stageHooks, 'stage'], [refs.actionHooks, 'action']] as const) {
      for (const k of keys) {
        const h = this.hooks.get(k);
        if (!h) errors.push(`System step "${k}" does not exist`);
        else if (!h.on.includes(where)) errors.push(`System step "${h.label}" cannot be used on ${where === 'stage' ? 'a stage' : 'an action'}`);
      }
    }
    return { valid: errors.length === 0, errors, warnings, definition: def };
  }

  private async version(processId: string, versionId: string) {
    const v = await this.prisma.processVersion.findFirst({ where: { id: versionId, processId } });
    if (!v) throw new NotFoundException('Process version not found');
    return v;
  }

  /** Drafts may be saved while incomplete; publishing needs a clean check. */
  async saveDraft(processId: string, versionId: string, raw: unknown) {
    const v = await this.version(processId, versionId);
    if (v.status !== 'DRAFT') throw new BadRequestException('Published versions cannot be changed. Start a new draft.');
    const parsed = definitionSchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException(definitionErrors(parsed.error.issues));
    await this.prisma.processVersion.update({ where: { id: v.id }, data: { definition: parsed.data as unknown as Prisma.InputJsonValue } });
    return { process: await this.get(processId), report: await this.check(parsed.data) };
  }

  async newDraft(processId: string) {
    const p = await this.get(processId);
    if (p.versions.some((v) => v.status === 'DRAFT')) throw new BadRequestException('This process already has a draft');
    const latest = p.versions[0];
    await this.prisma.processVersion.create({
      data: { tenantId: requireTenantId(), processId, version: (latest?.version ?? 0) + 1, status: 'DRAFT', definition: (latest?.definition ?? EMPTY_PROCESS) as Prisma.InputJsonValue },
    });
    return this.get(processId);
  }

  async discardDraft(processId: string, versionId: string) {
    const v = await this.version(processId, versionId);
    if (v.status !== 'DRAFT') throw new BadRequestException('Only drafts can be discarded');
    if ((await this.prisma.processVersion.count({ where: { processId } })) === 1) throw new BadRequestException('A process needs at least one version; delete the process instead');
    await this.prisma.processVersion.delete({ where: { id: v.id } });
    return this.get(processId);
  }

  async publish(processId: string, versionId: string) {
    const p = await this.get(processId);
    const v = await this.version(processId, versionId);
    if (v.status !== 'DRAFT') throw new BadRequestException('Only drafts can be published');
    const report = await this.check(v.definition);
    if (!report.valid) throw new BadRequestException(report.errors);
    await this.prisma.$transaction([
      this.prisma.processVersion.updateMany({ where: { processId, status: 'PUBLISHED' }, data: { status: 'RETIRED' } }),
      this.prisma.processVersion.update({ where: { id: v.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } }),
    ]);
    await this.audit.record({ action: 'process.published', entityType: 'Process', entityId: processId, summary: `Published ${p.name} version ${v.version}` });
    return this.get(processId);
  }
}

@Injectable()
export class QueuesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list() {
    const [queues, roles, openCounts] = await Promise.all([
      this.prisma.queue.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.role.findMany({ select: { id: true, name: true, users: { select: { user: { select: { id: true, status: true, performsTasks: true } } } } } }),
      this.prisma.task.groupBy({ by: ['queueId'], where: { status: 'OPEN' }, _count: true }),
    ]);
    return queues.map((q) => {
      const qRoles = roles.filter((r) => q.roleIds.includes(r.id));
      const members = new Set(qRoles.flatMap((r) => r.users.filter((u) => u.user.status === 'ACTIVE' && u.user.performsTasks).map((u) => u.user.id)));
      return { ...q, roles: qRoles.map((r) => ({ id: r.id, name: r.name })), memberCount: members.size, openTasks: openCounts.find((c) => c.queueId === q.id)?._count ?? 0 };
    });
  }

  private async checkRoles(roleIds: string[]) {
    if (roleIds.length && (await this.prisma.role.count({ where: { id: { in: roleIds } } })) !== new Set(roleIds).size) throw new BadRequestException('One or more roles do not exist');
  }

  async create(dto: QueueDto) {
    await this.checkRoles(dto.roleIds);
    if (await this.prisma.queue.findFirst({ where: { code: dto.code } })) throw new ConflictException('A queue with this code already exists');
    const q = await this.prisma.queue.create({ data: { tenantId: requireTenantId(), code: dto.code, name: dto.name, description: dto.description || null, roleIds: [...new Set(dto.roleIds)] } });
    await this.audit.record({ action: 'queue.created', entityType: 'Queue', entityId: q.id, summary: `Created queue ${q.name}`, after: dto });
    return q;
  }

  async update(id: string, dto: UpdateQueueDto) {
    const before = await this.prisma.queue.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Queue not found');
    if (dto.roleIds) await this.checkRoles(dto.roleIds);
    const q = await this.prisma.queue.update({
      where: { id },
      data: { name: dto.name, description: dto.description === undefined ? undefined : dto.description || null, roleIds: dto.roleIds ? [...new Set(dto.roleIds)] : undefined },
    });
    await this.audit.record({ action: 'queue.updated', entityType: 'Queue', entityId: id, summary: `Updated queue ${q.name}`, before, after: q });
    return q;
  }

  async remove(id: string) {
    const q = await this.prisma.queue.findUnique({ where: { id } });
    if (!q) throw new NotFoundException('Queue not found');
    if (await this.prisma.task.count({ where: { queueId: id, status: { in: ['OPEN', 'ON_HOLD'] } } })) throw new BadRequestException('The queue still has open tasks');
    const used = await this.prisma.processVersion.findMany({ where: { status: { not: 'RETIRED' } }, select: { definition: true, process: { select: { name: true } } } });
    const users = used.filter((v) => referencesOf(v.definition as ProcessDefinition).queues.includes(q.code)).map((v) => v.process.name);
    if (users.length) throw new BadRequestException(`Used by process: ${[...new Set(users)].join(', ')}`);
    await this.prisma.queue.delete({ where: { id } });
    await this.audit.record({ action: 'queue.deleted', entityType: 'Queue', entityId: id, summary: `Deleted queue ${q.name}` });
  }
}

@Controller('processes')
export class ProcessesController {
  constructor(private readonly processes: ProcessesService) {}

  @Get()
  @RequirePermissions('processes.view')
  list(@Query() q: PageQuery) {
    return this.processes.list(q);
  }

  @Get('hooks')
  @RequirePermissions('processes.view')
  hooks() {
    return this.processes.hookCatalog();
  }

  @Post('validate')
  @HttpCode(200)
  @RequirePermissions('processes.view')
  async validate(@Body() dto: DefinitionDto) {
    const { definition: _d, ...report } = await this.processes.check(dto.definition);
    return report;
  }

  @Get(':id')
  @RequirePermissions('processes.view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.processes.get(id);
  }

  @Post()
  @RequirePermissions('processes.manage')
  create(@Body() dto: ProcessDto) {
    return this.processes.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('processes.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProcessDto) {
    return this.processes.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('processes.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.processes.remove(id);
  }

  @Post(':id/versions')
  @RequirePermissions('processes.manage')
  newDraft(@Param('id', ParseUUIDPipe) id: string) {
    return this.processes.newDraft(id);
  }

  @Put(':id/versions/:versionId')
  @RequirePermissions('processes.manage')
  saveDraft(@Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string, @Body() dto: DefinitionDto) {
    return this.processes.saveDraft(id, versionId, dto.definition);
  }

  @Delete(':id/versions/:versionId')
  @RequirePermissions('processes.manage')
  discard(@Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.processes.discardDraft(id, versionId);
  }

  @Post(':id/versions/:versionId/publish')
  @HttpCode(200)
  @RequirePermissions('processes.manage')
  publish(@Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.processes.publish(id, versionId);
  }
}

@Controller('queues')
export class QueuesController {
  constructor(private readonly queues: QueuesService) {}

  /** Read by the process builder and the task screens. */
  @Get()
  list() {
    return this.queues.list();
  }

  @Post()
  @RequirePermissions('processes.manage')
  create(@Body() dto: QueueDto) {
    return this.queues.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('processes.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateQueueDto) {
    return this.queues.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('processes.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.queues.remove(id);
  }
}
