import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Prisma, ServiceCategory } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../common/decorators';
import { pageArgs, PageQuery } from '../common/pagination';
import { requireTenantId } from '../common/request-context';
import { allFields, FormSchema } from '../forms/schema';
import { PrismaService } from '../prisma/prisma.service';
import { ProcessDefinition, referencesOf } from '../processes/definition';
import { ProcessesService } from '../processes/processes';
import { BASE_VARIABLES } from '../templates/templates';
import { variablesIn } from '../templates/render';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const bool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

class ServiceDto {
  @Transform(trim) @Matches(/^[a-z][a-z0-9_]{2,59}$/, { message: 'code must be 3-60 lowercase letters, digits or underscores' }) code: string;
  @Transform(trim) @IsString() @Length(2, 120) name: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) nameAr?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) description?: string;
  @IsEnum(ServiceCategory) category: ServiceCategory;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() formId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() processId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() documentGroupId?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10000) sortOrder?: number;
}

class UpdateServiceDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) nameAr?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsEnum(ServiceCategory) category?: ServiceCategory;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() formId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() processId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() documentGroupId?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10000) sortOrder?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

class ServiceQuery extends PageQuery {
  @IsOptional() @IsEnum(ServiceCategory) category?: ServiceCategory;
  @IsOptional() @Transform(bool) @IsBoolean() active?: boolean;
}

export interface Readiness {
  ready: boolean;
  checks: { label: string; ok: boolean; detail?: string; blocking: boolean }[];
}

/** The service catalogue (M04): each service ties a form to a process. */
@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly processes: ProcessesService) {}

  async list(q: ServiceQuery) {
    const where: Prisma.ServiceWhereInput = {
      category: q.category, active: q.active,
      OR: q.search ? [{ name: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search, mode: 'insensitive' } }] : undefined,
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where, orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }], ...pageArgs(q),
        include: { form: { select: { id: true, name: true } }, process: { select: { id: true, name: true } }, _count: { select: { requests: true } } },
      }),
      this.prisma.service.count({ where }),
    ]);
    return { items: items.map(({ _count, ...s }) => ({ ...s, requestCount: _count.requests })), total, page: q.page, pageSize: q.pageSize };
  }

  async get(id: string) {
    const s = await this.prisma.service.findUnique({ where: { id }, include: { form: { select: { id: true, name: true } }, process: { select: { id: true, name: true } }, documentGroup: { select: { id: true, name: true } } } });
    if (!s) throw new NotFoundException('Service not found');
    return s;
  }

  private async checkLinks(formId?: string | null, processId?: string | null, documentGroupId?: string | null) {
    if (documentGroupId && !(await this.prisma.documentGroup.findUnique({ where: { id: documentGroupId } }))) throw new BadRequestException('Document group not found');
    if (formId && !(await this.prisma.form.findUnique({ where: { id: formId } }))) throw new BadRequestException('Form not found');
    if (processId && !(await this.prisma.process.findUnique({ where: { id: processId } }))) throw new BadRequestException('Process not found');
  }

  async create(dto: ServiceDto) {
    await this.checkLinks(dto.formId, dto.processId, dto.documentGroupId);
    if (await this.prisma.service.findFirst({ where: { code: dto.code } })) throw new ConflictException('A service with this code already exists');
    const s = await this.prisma.service.create({
      data: {
        tenantId: requireTenantId(), code: dto.code, name: dto.name, nameAr: dto.nameAr || null, description: dto.description || null,
        category: dto.category, formId: dto.formId ?? null, processId: dto.processId ?? null, documentGroupId: dto.documentGroupId ?? null, sortOrder: dto.sortOrder ?? 0, active: false,
      },
    });
    await this.audit.record({ action: 'service.created', entityType: 'Service', entityId: s.id, summary: `Created service ${s.name}`, after: dto });
    return this.get(s.id);
  }

  async update(id: string, dto: UpdateServiceDto) {
    const before = await this.get(id);
    await this.checkLinks(dto.formId, dto.processId, dto.documentGroupId);
    const linksChanged = (dto.formId !== undefined && dto.formId !== before.formId) || (dto.processId !== undefined && dto.processId !== before.processId);
    if (before.active && linksChanged && dto.active !== false) throw new BadRequestException('Deactivate the service before changing its form or process');
    await this.prisma.service.update({
      where: { id },
      data: {
        name: dto.name, nameAr: dto.nameAr === undefined ? undefined : dto.nameAr || null, description: dto.description === undefined ? undefined : dto.description || null,
        category: dto.category, formId: dto.formId, processId: dto.processId, documentGroupId: dto.documentGroupId, sortOrder: dto.sortOrder,
        active: dto.active === false ? false : undefined,
      },
    });
    // Activation needs a ready configuration; other changes above are kept either way.
    if (dto.active === true && !before.active) {
      const r = await this.readiness(id);
      if (!r.ready) throw new BadRequestException(['The service cannot be activated yet:', ...r.checks.filter((c) => c.blocking && !c.ok).map((c) => `${c.label}${c.detail ? `: ${c.detail}` : ''}`)]);
      await this.prisma.service.update({ where: { id }, data: { active: true } });
    }
    const after = await this.get(id);
    await this.audit.record({
      action: 'service.updated', entityType: 'Service', entityId: id, summary: `Updated service ${after.name}${before.active !== after.active ? (after.active ? ' (activated)' : ' (deactivated)') : ''}`,
      before: { name: before.name, active: before.active, formId: before.formId, processId: before.processId }, after: { name: after.name, active: after.active, formId: after.formId, processId: after.processId },
    });
    return after;
  }

  async remove(id: string) {
    const s = await this.get(id);
    if (await this.prisma.request.count({ where: { serviceId: id } })) throw new BadRequestException('This service has requests; deactivate it instead');
    await this.prisma.service.delete({ where: { id } });
    await this.audit.record({ action: 'service.deleted', entityType: 'Service', entityId: id, summary: `Deleted service ${s.name}` });
  }

  /** Everything that must be true before customers can use the service. */
  async readiness(id: string): Promise<Readiness> {
    const s = await this.get(id);
    const checks: Readiness['checks'] = [];
    const add = (label: string, ok: boolean, detail?: string, blocking = true) => checks.push({ label, ok, detail, blocking });

    const fv = s.formId ? await this.prisma.formVersion.findFirst({ where: { formId: s.formId, status: 'PUBLISHED' } }) : null;
    const pv = s.processId ? await this.prisma.processVersion.findFirst({ where: { processId: s.processId, status: 'PUBLISHED' } }) : null;
    add('Form chosen', !!s.formId, undefined, false);
    if (s.formId) add('Form published', !!fv, fv ? `version ${fv.version}` : 'publish a version of the form');
    add('Process chosen', !!s.processId, s.processId ? undefined : 'choose a process');
    if (s.processId) add('Process published', !!pv, pv ? `version ${pv.version}` : 'publish a version of the process');
    if (s.documentGroupId) {
      const group = await this.prisma.documentGroup.findUnique({ where: { id: s.documentGroupId } });
      const items = (group?.items ?? []) as { documentTypeId: string }[];
      const active = await this.prisma.masterItem.count({ where: { typeKey: 'document_type', active: true, id: { in: items.map((i) => i.documentTypeId) } } });
      add('Document group has documents', active > 0, `${active} of ${items.length} document type(s) active`, false);
    }

    if (pv) {
      const def = pv.definition as unknown as ProcessDefinition;
      const report = await this.processes.check(def);
      add('Process checks', report.valid, report.errors.join('; ') || undefined);
      const refs = referencesOf(def);
      const fields = new Set(fv ? allFields(fv.schema as unknown as FormSchema).map((f) => f.key) : []);
      const unknownFields = refs.fields.filter((f) => !fields.has(f));
      add('Stage field permissions match the form', unknownFields.length === 0, unknownFields.length ? `not on the form: ${unknownFields.join(', ')}` : undefined, false);

      // Template variables that the form does not provide.
      const codes = [...refs.documents, ...refs.emails, ...refs.whatsapp];
      if (codes.length) {
        const tpls = await this.prisma.template.findMany({ where: { code: { in: codes } } });
        const known = new Set([...BASE_VARIABLES.map((v) => v.path), ...[...fields].flatMap((f) => [`data.${f}`, `raw.${f}`]), 'tenant.nameAr', 'service.nameAr', 'stage.customerLabel']);
        const missing = [...new Set(tpls.flatMap((t) => variablesIn(`${t.subject ?? ''} ${t.body}`)).filter((v) => !known.has(v)))];
        add('Template variables exist', missing.length === 0, missing.length ? `unknown: ${missing.join(', ')}` : undefined, false);
      }

      // Each queue must have someone who can pick up its tasks.
      const queues = await this.prisma.queue.findMany({ where: { code: { in: refs.queues } } });
      for (const q of queues) {
        const members = await this.prisma.staffUser.count({ where: { status: 'ACTIVE', performsTasks: true, roles: { some: { roleId: { in: q.roleIds } } } } });
        add(`Queue "${q.name}" has staff`, members > 0, members ? `${members} member(s)` : 'give a role in this queue to at least one active staff member', false);
      }
    }
    return { ready: checks.every((c) => c.ok || !c.blocking), checks };
  }
}

@Controller('services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  @RequirePermissions('services.view')
  list(@Query() q: ServiceQuery) {
    return this.services.list(q);
  }

  @Get(':id')
  @RequirePermissions('services.view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.get(id);
  }

  @Get(':id/readiness')
  @RequirePermissions('services.view')
  readiness(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.readiness(id);
  }

  @Post()
  @RequirePermissions('services.manage')
  create(@Body() dto: ServiceDto) {
    return this.services.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('services.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateServiceDto) {
    return this.services.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('services.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.services.remove(id);
  }
}
