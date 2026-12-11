import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsObject, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../common/decorators';
import { pageArgs, PageQuery } from '../common/pagination';
import { requireTenantId } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { allFields, EMPTY_FORM, FormSchema, formSchemaSchema } from './schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class FormDto {
  @Transform(trim) @Matches(/^[a-z][a-z0-9_]{2,59}$/, { message: 'code must be 3-60 lowercase letters, digits or underscores' }) code: string;
  @Transform(trim) @IsString() @Length(2, 120) name: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) description?: string;
}

class UpdateFormDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) description?: string;
}

class SchemaDto {
  @IsObject() schema: Record<string, unknown>;
}

/** Shared rules for versioned definitions (forms and processes). */
export function definitionErrors(issues: { message: string; path: PropertyKey[] }[]) {
  return issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message));
}

@Injectable()
export class FormsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list(q: PageQuery) {
    const where: Prisma.FormWhereInput = q.search ? { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search, mode: 'insensitive' } }] } : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.form.findMany({
        where, orderBy: { name: 'asc' }, ...pageArgs(q),
        include: { versions: { select: { id: true, version: true, status: true }, orderBy: { version: 'desc' } }, _count: { select: { services: true } } },
      }),
      this.prisma.form.count({ where }),
    ]);
    return {
      items: rows.map(({ versions, _count, ...f }) => ({
        ...f, serviceCount: _count.services,
        published: versions.find((v) => v.status === 'PUBLISHED')?.version ?? null,
        hasDraft: versions.some((v) => v.status === 'DRAFT'),
      })),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  async get(id: string) {
    const form = await this.prisma.form.findUnique({
      where: { id },
      include: { versions: { orderBy: { version: 'desc' } }, services: { select: { id: true, name: true, active: true } } },
    });
    if (!form) throw new NotFoundException('Form not found');
    return form;
  }

  async create(dto: FormDto) {
    if (await this.prisma.form.findFirst({ where: { code: dto.code } })) throw new ConflictException('A form with this code already exists');
    const tenantId = requireTenantId();
    const form = await this.prisma.form.create({
      data: {
        tenantId, code: dto.code, name: dto.name, description: dto.description || null,
        versions: { create: { tenantId, version: 1, status: 'DRAFT', schema: EMPTY_FORM as unknown as Prisma.InputJsonValue } },
      },
    });
    await this.audit.record({ action: 'form.created', entityType: 'Form', entityId: form.id, summary: `Created form ${form.name}`, after: dto });
    return this.get(form.id);
  }

  async update(id: string, dto: UpdateFormDto) {
    await this.get(id);
    await this.prisma.form.update({ where: { id }, data: { name: dto.name, description: dto.description === undefined ? undefined : dto.description || null } });
    await this.audit.record({ action: 'form.updated', entityType: 'Form', entityId: id, summary: `Renamed or described form`, after: dto });
    return this.get(id);
  }

  async remove(id: string) {
    const form = await this.get(id);
    if (form.services.length) throw new BadRequestException(`Used by service: ${form.services.map((s) => s.name).join(', ')}`);
    if (await this.prisma.request.count({ where: { formVersion: { formId: id } } })) throw new BadRequestException('Requests were filed on this form; it cannot be deleted');
    await this.prisma.form.delete({ where: { id } });
    await this.audit.record({ action: 'form.deleted', entityType: 'Form', entityId: id, summary: `Deleted form ${form.name}` });
  }

  /** Validates a form layout, including that master lists exist. Returns the parsed schema. */
  async check(raw: unknown): Promise<FormSchema> {
    const parsed = formSchemaSchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException(definitionErrors(parsed.error.issues));
    const types = new Set((await this.prisma.masterType.findMany({ select: { key: true } })).map((t) => t.key));
    const missing = allFields(parsed.data).filter((f) => f.type === 'master' && !types.has(f.masterType!));
    if (missing.length) throw new BadRequestException(missing.map((f) => `${f.label}: master list "${f.masterType}" does not exist`));
    return parsed.data;
  }

  private async version(formId: string, versionId: string) {
    const v = await this.prisma.formVersion.findFirst({ where: { id: versionId, formId } });
    if (!v) throw new NotFoundException('Form version not found');
    return v;
  }

  async saveDraft(formId: string, versionId: string, raw: unknown) {
    const v = await this.version(formId, versionId);
    if (v.status !== 'DRAFT') throw new BadRequestException('Published versions cannot be changed. Start a new draft.');
    const schema = await this.check(raw);
    await this.prisma.formVersion.update({ where: { id: v.id }, data: { schema: schema as unknown as Prisma.InputJsonValue } });
    return this.get(formId);
  }

  /** Starts a new draft from the latest version. Only one draft at a time. */
  async newDraft(formId: string) {
    const form = await this.get(formId);
    if (form.versions.some((v) => v.status === 'DRAFT')) throw new BadRequestException('This form already has a draft');
    const latest = form.versions[0];
    await this.prisma.formVersion.create({
      data: { tenantId: requireTenantId(), formId, version: (latest?.version ?? 0) + 1, status: 'DRAFT', schema: (latest?.schema ?? EMPTY_FORM) as Prisma.InputJsonValue },
    });
    return this.get(formId);
  }

  async discardDraft(formId: string, versionId: string) {
    const v = await this.version(formId, versionId);
    if (v.status !== 'DRAFT') throw new BadRequestException('Only drafts can be discarded');
    if ((await this.prisma.formVersion.count({ where: { formId } })) === 1) throw new BadRequestException('A form needs at least one version; delete the form instead');
    await this.prisma.formVersion.delete({ where: { id: v.id } });
    return this.get(formId);
  }

  /** Publishes a draft. The previous published version is retired; requests already filed keep using it. */
  async publish(formId: string, versionId: string) {
    const form = await this.get(formId);
    const v = await this.version(formId, versionId);
    if (v.status !== 'DRAFT') throw new BadRequestException('Only drafts can be published');
    const schema = await this.check(v.schema);
    if (!allFields(schema).some((f) => f.type !== 'info')) throw new BadRequestException('Add at least one field before publishing');
    await this.prisma.$transaction([
      this.prisma.formVersion.updateMany({ where: { formId, status: 'PUBLISHED' }, data: { status: 'RETIRED' } }),
      this.prisma.formVersion.update({ where: { id: v.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } }),
    ]);
    await this.audit.record({ action: 'form.published', entityType: 'Form', entityId: formId, summary: `Published ${form.name} version ${v.version}` });
    return this.get(formId);
  }
}

@Controller('forms')
export class FormsController {
  constructor(private readonly forms: FormsService) {}

  @Get()
  @RequirePermissions('forms.view')
  list(@Query() q: PageQuery) {
    return this.forms.list(q);
  }

  @Get(':id')
  @RequirePermissions('forms.view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.forms.get(id);
  }

  @Post()
  @RequirePermissions('forms.manage')
  create(@Body() dto: FormDto) {
    return this.forms.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('forms.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFormDto) {
    return this.forms.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('forms.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.forms.remove(id);
  }

  /** Checks a layout without saving (live feedback in the builder). */
  @Post('validate')
  @HttpCode(200)
  @RequirePermissions('forms.view')
  async validate(@Body() dto: SchemaDto) {
    try {
      await this.forms.check(dto.schema);
      return { valid: true, errors: [] };
    } catch (e) {
      if (e instanceof BadRequestException) {
        const m = (e.getResponse() as { message: string | string[] }).message;
        return { valid: false, errors: Array.isArray(m) ? m : [m] };
      }
      throw e;
    }
  }

  @Post(':id/versions')
  @RequirePermissions('forms.manage')
  newDraft(@Param('id', ParseUUIDPipe) id: string) {
    return this.forms.newDraft(id);
  }

  @Put(':id/versions/:versionId')
  @RequirePermissions('forms.manage')
  saveDraft(@Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string, @Body() dto: SchemaDto) {
    return this.forms.saveDraft(id, versionId, dto.schema);
  }

  @Delete(':id/versions/:versionId')
  @RequirePermissions('forms.manage')
  discard(@Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.forms.discardDraft(id, versionId);
  }

  @Post(':id/versions/:versionId/publish')
  @HttpCode(200)
  @RequirePermissions('forms.manage')
  publish(@Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.forms.publish(id, versionId);
  }
}

@Module({ controllers: [FormsController], providers: [FormsService], exports: [FormsService] })
export class FormsModule {}
