import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsObject, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../common/decorators';
import { requireTenantId } from '../common/request-context';
import { MasterField, masterFieldsSchema } from '../masters/fields';
import { PlatformPrisma, PrismaService } from '../prisma/prisma.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// ------------------------------------------------------------ document groups

class GroupItemDto {
  @IsUUID() documentTypeId: string;
  @IsBoolean() required: boolean;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) note?: string;
}

class DocumentGroupDto {
  @Transform(trim) @Matches(/^[a-z][a-z0-9_]{2,59}$/, { message: 'code must be 3-60 lowercase letters, digits or underscores' }) code: string;
  @Transform(trim) @IsString() @Length(2, 120) name: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) nameAr?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => GroupItemDto) items?: GroupItemDto[];
}

class UpdateDocumentGroupDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) nameAr?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => GroupItemDto) items?: GroupItemDto[];
}

/** Documents Group (Manage Process): the uploads a service asks for. Requests pin the list when they start. */
@Injectable()
export class DocumentGroupsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list() {
    const groups = await this.prisma.documentGroup.findMany({ orderBy: { name: 'asc' }, include: { services: { select: { id: true, name: true } } } });
    return groups.map((g) => ({ ...g, itemCount: (g.items as unknown[]).length }));
  }

  async get(id: string) {
    const g = await this.prisma.documentGroup.findUnique({ where: { id }, include: { services: { select: { id: true, name: true, active: true } } } });
    if (!g) throw new NotFoundException('Document group not found');
    const items = g.items as unknown as GroupItemDto[];
    const types = await this.prisma.masterItem.findMany({ where: { typeKey: 'document_type', id: { in: items.map((i) => i.documentTypeId) } }, select: { id: true, code: true, name: true, nameAr: true, active: true, attributes: true } });
    return { ...g, items: items.map((i) => ({ ...i, documentType: types.find((t) => t.id === i.documentTypeId) ?? null })) };
  }

  private async checkItems(items: GroupItemDto[] = []) {
    const ids = items.map((i) => i.documentTypeId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Each document can appear once in a group');
    const found = ids.length ? await this.prisma.masterItem.count({ where: { typeKey: 'document_type', id: { in: ids } } }) : 0;
    if (found !== ids.length) throw new BadRequestException('Some documents are not in the document types list');
    return items.map((i) => ({ documentTypeId: i.documentTypeId, required: i.required, ...(i.note ? { note: i.note } : {}) })) as unknown as Prisma.InputJsonValue;
  }

  async create(dto: DocumentGroupDto) {
    if (await this.prisma.documentGroup.findFirst({ where: { code: dto.code } })) throw new ConflictException('A document group with this code already exists');
    const g = await this.prisma.documentGroup.create({
      data: { tenantId: requireTenantId(), code: dto.code, name: dto.name, nameAr: dto.nameAr || null, description: dto.description || null, items: await this.checkItems(dto.items) },
    });
    await this.audit.record({ action: 'document_group.created', entityType: 'DocumentGroup', entityId: g.id, summary: `Created document group ${g.name}`, after: dto });
    return this.get(g.id);
  }

  async update(id: string, dto: UpdateDocumentGroupDto) {
    const before = await this.get(id);
    await this.prisma.documentGroup.update({
      where: { id },
      data: {
        name: dto.name, nameAr: dto.nameAr === undefined ? undefined : dto.nameAr || null, description: dto.description === undefined ? undefined : dto.description || null,
        items: dto.items ? await this.checkItems(dto.items) : undefined,
      },
    });
    const after = await this.get(id);
    await this.audit.record({ action: 'document_group.updated', entityType: 'DocumentGroup', entityId: id, summary: `Updated document group ${after.name}`, before: { name: before.name, items: before.items.length }, after: { name: after.name, items: after.items.length } });
    return after;
  }

  async remove(id: string) {
    const g = await this.get(id);
    if (g.services.length) throw new BadRequestException(`Used by: ${g.services.map((s) => s.name).join(', ')}`);
    await this.prisma.documentGroup.delete({ where: { id } });
    await this.audit.record({ action: 'document_group.deleted', entityType: 'DocumentGroup', entityId: id, summary: `Deleted document group ${g.name}` });
  }
}

@Controller('document-groups')
export class DocumentGroupsController {
  constructor(private readonly groups: DocumentGroupsService) {}

  @Get()
  @RequirePermissions('services.view')
  list() {
    return this.groups.list();
  }

  @Get(':id')
  @RequirePermissions('services.view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.groups.get(id);
  }

  @Post()
  @RequirePermissions('services.manage')
  create(@Body() dto: DocumentGroupDto) {
    return this.groups.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('services.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDocumentGroupDto) {
    return this.groups.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('services.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.groups.remove(id);
  }
}

// ------------------------------------------------------------ custom fields on company and employee records

export const RECORD_ENTITIES = ['COMPANY', 'EMPLOYEE'] as const;
type RecordEntity = (typeof RECORD_ENTITIES)[number];
const entityPipe = new ParseEnumPipe(Object.fromEntries(RECORD_ENTITIES.map((e) => [e, e])));

class FieldSetDto {
  @IsArray() fields: unknown[];
  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) groupUpdate?: string[];
}

/** Manage Employee Fields and Group Employee Field Update: extra fields on company and employee records. */
@Injectable()
export class CustomFieldsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list() {
    const rows = await this.prisma.customFieldSet.findMany();
    return RECORD_ENTITIES.map((entity) => {
      const r = rows.find((x) => x.entity === entity);
      return { entity, fields: (r?.fields ?? []) as unknown as MasterField[], groupUpdate: r?.groupUpdate ?? [], updatedAt: r?.updatedAt ?? null };
    });
  }

  async save(entity: RecordEntity, dto: FieldSetDto) {
    const parsed = masterFieldsSchema.safeParse(dto.fields);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => i.message));
    for (const f of parsed.data.filter((x) => x.type === 'reference')) {
      if (!(await this.prisma.masterType.findFirst({ where: { key: f.refType } }))) throw new BadRequestException(`${f.label}: master type "${f.refType}" does not exist`);
    }
    const keys = new Set(parsed.data.map((f) => f.key));
    const groupUpdate = [...new Set(dto.groupUpdate ?? [])].filter((k) => keys.has(k));
    const existing = await this.prisma.customFieldSet.findFirst({ where: { entity } });
    const fields = parsed.data as unknown as Prisma.InputJsonValue;
    if (existing) await this.prisma.customFieldSet.update({ where: { id: existing.id }, data: { fields, groupUpdate } });
    else await this.prisma.customFieldSet.create({ data: { tenantId: requireTenantId(), entity, fields, groupUpdate } });
    await this.audit.record({
      action: 'custom_fields.updated', entityType: 'CustomFieldSet', entityId: entity, summary: `Updated ${entity.toLowerCase()} fields (${parsed.data.length} field${parsed.data.length === 1 ? '' : 's'})`,
      before: existing ? { fields: existing.fields, groupUpdate: existing.groupUpdate } : undefined, after: { fields: parsed.data, groupUpdate },
    });
    return (await this.list()).find((x) => x.entity === entity);
  }
}

@Controller('custom-fields')
export class CustomFieldsController {
  constructor(private readonly fields: CustomFieldsService) {}

  @Get()
  @RequirePermissions('masters.view')
  list() {
    return this.fields.list();
  }

  @Put(':entity')
  @RequirePermissions('masters.manage')
  save(@Param('entity', entityPipe) entity: RecordEntity, @Body() dto: FieldSetDto) {
    return this.fields.save(entity, dto);
  }
}

// ------------------------------------------------------------ initial processes

/** Customer journeys whose first request is a configured service (Initial Process). The portal starts these from Phase 3. */
export const ENTRY_POINTS = [
  { key: 'NAME_RESERVATION', label: 'Name reservation', phase: 3 },
  { key: 'COMPANY_FORMATION', label: 'New company (formation)', phase: 3 },
  { key: 'LICENCE_RENEWAL', label: 'Licence renewal', phase: 4 },
  { key: 'LICENCE_AMENDMENT', label: 'Licence amendment', phase: 4 },
  { key: 'COMPANY_DEREGISTRATION', label: 'Deregistration', phase: 4 },
  { key: 'EMPLOYEE_VISA', label: 'New employee visa', phase: 5 },
  { key: 'VISA_RENEWAL', label: 'Visa renewal', phase: 5 },
  { key: 'VISA_CANCELLATION', label: 'Visa cancellation', phase: 5 },
] as const;

class InitialProcessesDto {
  @IsObject() services: Record<string, string | null>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class InitialProcessesService {
  constructor(private readonly platform: PlatformPrisma, private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private async current(): Promise<{ settings: Record<string, unknown>; map: Record<string, string> }> {
    const t = await this.platform.tenant.findUniqueOrThrow({ where: { id: requireTenantId() } });
    const settings = (t.settings ?? {}) as Record<string, unknown>;
    return { settings, map: (settings.initialServices ?? {}) as Record<string, string> };
  }

  async list() {
    const { map } = await this.current();
    const ids = Object.values(map).filter(Boolean);
    const services = ids.length ? await this.prisma.service.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, active: true, processId: true } }) : [];
    return ENTRY_POINTS.map((e) => ({ ...e, service: services.find((s) => s.id === map[e.key]) ?? null }));
  }

  async save(dto: InitialProcessesDto) {
    const { settings, map: before } = await this.current();
    const next: Record<string, string> = {};
    for (const e of ENTRY_POINTS) {
      const v = dto.services[e.key];
      if (v === undefined) { if (before[e.key]) next[e.key] = before[e.key]; continue; }
      if (v === null || v === '') continue;
      if (!UUID.test(v)) throw new BadRequestException(`${e.label}: choose a service`);
      next[e.key] = v;
    }
    const unknown = Object.keys(dto.services).filter((k) => !ENTRY_POINTS.some((e) => e.key === k));
    if (unknown.length) throw new BadRequestException(`Unknown entry point(s): ${unknown.join(', ')}`);
    const ids = [...new Set(Object.values(next))];
    if (ids.length && (await this.prisma.service.count({ where: { id: { in: ids } } })) !== ids.length) throw new BadRequestException('Some services were not found');
    await this.platform.tenant.update({ where: { id: requireTenantId() }, data: { settings: { ...settings, initialServices: next } as Prisma.InputJsonValue } });
    await this.audit.record({ action: 'initial_processes.updated', entityType: 'Tenant', entityId: requireTenantId(), summary: 'Updated initial processes', before, after: next });
    return this.list();
  }
}

@Controller('initial-processes')
export class InitialProcessesController {
  constructor(private readonly initial: InitialProcessesService) {}

  @Get()
  @RequirePermissions('services.view')
  list() {
    return this.initial.list();
  }

  @Put()
  @RequirePermissions('services.manage')
  save(@Body() dto: InitialProcessesDto) {
    return this.initial.save(dto);
  }
}

@Module({
  controllers: [DocumentGroupsController, CustomFieldsController, InitialProcessesController],
  providers: [DocumentGroupsService, CustomFieldsService, InitialProcessesService],
})
export class ConfigCoreModule {}
