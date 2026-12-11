import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Prisma, Template, TemplateChannel } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsObject, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../common/decorators';
import { pageArgs, PageQuery } from '../common/pagination';
import { requireTenantId } from '../common/request-context';
import { config } from '../config/config';
import { PrismaService } from '../prisma/prisma.service';
import { TenantBranding, TenantsModule, TenantsService } from '../tenants/tenants';
import { documentShell, render, TemplateContext, textToHtml, variablesIn } from './render';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class TemplateDto {
  @Transform(trim) @Matches(/^[a-z][a-z0-9_]{2,59}$/, { message: 'code must be 3-60 lowercase letters, digits or underscores' }) code: string;
  @Transform(trim) @IsString() @Length(2, 120) name: string;
  @IsEnum(TemplateChannel) channel: TemplateChannel;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) description?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) subject?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) subjectAr?: string;
  @IsString() @Length(1, 200_000) body: string;
  @IsOptional() @IsString() @MaxLength(200_000) bodyAr?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class UpdateTemplateDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) description?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) subject?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) subjectAr?: string;
  @IsOptional() @IsString() @Length(1, 200_000) body?: string;
  @IsOptional() @IsString() @MaxLength(200_000) bodyAr?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

class TemplateQuery extends PageQuery {
  @IsOptional() @IsEnum(TemplateChannel) channel?: TemplateChannel;
}

class PreviewDto {
  @IsOptional() @IsString() @MaxLength(200) subject?: string;
  @IsOptional() @IsString() @MaxLength(200_000) body?: string;
  @IsOptional() @IsEnum(TemplateChannel) channel?: TemplateChannel;
  /** Values to use instead of the samples, e.g. { data: { companyName: "Acme" } }. */
  @IsOptional() @IsObject() context?: TemplateContext;
}

/** The variables every template can use. Form fields add data.<fieldKey>. */
export const BASE_VARIABLES: { path: string; description: string; sample: unknown }[] = [
  { path: 'tenant.name', description: 'Free zone name', sample: 'SWB Free Zone' },
  { path: 'request.number', description: 'Request number', sample: 'REQ-2027-000042' },
  { path: 'request.status', description: 'Request status', sample: 'IN_PROGRESS' },
  { path: 'request.submittedAt', description: 'Submitted on (use | date)', sample: '2027-01-04T09:30:00.000Z' },
  { path: 'request.link', description: 'Link to the request in the back office', sample: 'http://localhost:3100/requests/…' },
  { path: 'service.name', description: 'Service name', sample: 'NOC letter' },
  { path: 'stage.name', description: 'Current stage', sample: 'Under review' },
  { path: 'applicant.name', description: 'Applicant name', sample: 'Layla Haddad' },
  { path: 'applicant.email', description: 'Applicant email', sample: 'layla@example.com' },
  { path: 'task.name', description: 'Task name (task emails)', sample: 'Review application' },
  { path: 'task.comment', description: 'Comment entered with the decision', sample: 'Please upload a clearer passport copy.' },
  { path: 'today', description: 'Today’s date (use | date)', sample: new Date().toISOString().slice(0, 10) },
  { path: 'request.portalLink', description: 'Link to the request on the customer portal', sample: 'http://localhost:3200/requests/…' },
  { path: 'company.name', description: 'Company name', sample: 'Falcon Trading FZ-LLC' },
  { path: 'company.licenceNumber', description: 'Licence number (set when the company is activated)', sample: 'SWB-2027-00042' },
  { path: 'company.legalForm', description: 'Company type', sample: 'Free Zone Limited Liability Company' },
  { path: 'company.licenceType', description: 'Licence type', sample: 'COMMERCIAL' },
  { path: 'company.issueDate', description: 'Licence issue date (use | date)', sample: '2027-01-10' },
  { path: 'company.expiryDate', description: 'Licence expiry date (use | date)', sample: '2028-01-09' },
  { path: 'company.shareCapital', description: 'Share capital in AED (use | money)', sample: 50000 },
  { path: 'company.shareCount', description: 'Number of shares', sample: 50 },
  { path: 'company.shareValue', description: 'Value of one share in AED', sample: 1000 },
  { path: 'company.activities', description: 'Licensed activities, comma-separated', sample: 'General trading, Software development' },
  { path: 'company.manager', description: 'Manager’s name', sample: 'Layla Haddad' },
  { path: 'company.directors', description: 'Directors, comma-separated', sample: 'Layla Haddad, Omar Saleh' },
  { path: 'company.officeType', description: 'Office type', sample: 'flexi desk' },
  { path: 'company.address', description: 'Company address', sample: 'Business Centre, Unit 12' },
  { path: 'blocks.activities', description: 'Table of licensed activities (HTML)', sample: '<table><tr><td>4610</td><td>General trading</td></tr></table>' },
  { path: 'blocks.shareholders', description: 'Share register table (HTML)', sample: '<table><tr><td>Layla Haddad</td><td>100%</td></tr></table>' },
  { path: 'blocks.officers', description: 'Directors, manager and secretary (HTML)', sample: '<table><tr><td>Layla Haddad</td><td>Manager</td></tr></table>' },
  { path: 'blocks.ubos', description: 'Beneficial owners (HTML)', sample: '<table><tr><td>Layla Haddad</td><td>Directly</td></tr></table>' },
  { path: 'blocks.qr', description: 'Verification QR code (documents only)', sample: '<div style="width:110px;height:110px;border:1px solid #000;display:flex;align-items:center;justify-content:center;font-size:9pt">QR</div>' },
  { path: 'document.verifyUrl', description: 'Verification link printed under the QR code', sample: 'http://localhost:3200/verify/ABCD2345EF' },
  { path: 'document.code', description: 'Verification code', sample: 'ABCD2345EF' },
];

export function sampleContext(extra: Record<string, unknown> = {}): TemplateContext {
  const ctx: TemplateContext = {};
  for (const v of BASE_VARIABLES) {
    const [head, tail] = v.path.split('.');
    if (tail) ctx[head] = { ...((ctx[head] as object) ?? {}), [tail]: v.sample };
    else ctx[head] = v.sample;
  }
  return { ...ctx, data: extra };
}

export interface Rendered {
  subject?: string;
  body: string;
  html?: string;
  missing: string[];
}

@Injectable()
export class TemplatesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly tenants: TenantsService) {}

  async list(q: TemplateQuery) {
    const where: Prisma.TemplateWhereInput = {
      channel: q.channel,
      OR: q.search ? [{ name: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search, mode: 'insensitive' } }] : undefined,
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.template.findMany({ where, orderBy: [{ channel: 'asc' }, { name: 'asc' }], ...pageArgs(q), select: { id: true, code: true, name: true, channel: true, description: true, version: true, active: true, updatedAt: true } }),
      this.prisma.template.count({ where }),
    ]);
    return { items, total, page: q.page, pageSize: q.pageSize };
  }

  async get(id: string) {
    const t = await this.prisma.template.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Template not found');
    return t;
  }

  findByCode(code: string) {
    return this.prisma.template.findFirst({ where: { code } });
  }

  async create(dto: TemplateDto) {
    if (await this.findByCode(dto.code)) throw new ConflictException('A template with this code already exists');
    if (dto.channel === 'EMAIL' && !dto.subject) throw new BadRequestException('Emails need a subject');
    const t = await this.prisma.template.create({
      data: { tenantId: requireTenantId(), ...dto, subject: dto.channel === 'EMAIL' ? dto.subject : null, subjectAr: dto.channel === 'EMAIL' ? dto.subjectAr || null : null, bodyAr: dto.bodyAr || null, description: dto.description || null },
    });
    await this.audit.record({ action: 'template.created', entityType: 'Template', entityId: t.id, summary: `Created ${t.channel.toLowerCase()} template ${t.name}`, after: { code: t.code, name: t.name } });
    return t;
  }

  async update(id: string, dto: UpdateTemplateDto) {
    const before = await this.get(id);
    const contentChanged = (['subject', 'subjectAr', 'body', 'bodyAr'] as const).some((k) => dto[k] !== undefined && (dto[k] || null) !== before[k]);
    const t = await this.prisma.template.update({
      where: { id },
      data: {
        name: dto.name, active: dto.active,
        description: dto.description === undefined ? undefined : dto.description || null,
        subject: dto.subject === undefined || before.channel !== 'EMAIL' ? undefined : dto.subject || null,
        subjectAr: dto.subjectAr === undefined || before.channel !== 'EMAIL' ? undefined : dto.subjectAr || null,
        body: dto.body, bodyAr: dto.bodyAr === undefined ? undefined : dto.bodyAr || null,
        version: contentChanged ? { increment: 1 } : undefined,
      },
    });
    await this.audit.record({
      action: 'template.updated', entityType: 'Template', entityId: id, summary: `Updated template ${t.name}${contentChanged ? ` (now version ${t.version})` : ''}`,
      before: { name: before.name, version: before.version, active: before.active }, after: { name: t.name, version: t.version, active: t.active },
    });
    return t;
  }

  async remove(id: string) {
    const t = await this.get(id);
    const used = await this.prisma.processVersion.findMany({ where: { status: { not: 'RETIRED' } }, select: { definition: true, process: { select: { name: true } } } });
    const users = used.filter((v) => JSON.stringify(v.definition).includes(`"${t.code}"`)).map((v) => v.process.name);
    if (users.length) throw new BadRequestException(`Used by process: ${[...new Set(users)].join(', ')}. Deactivate it instead.`);
    await this.prisma.template.delete({ where: { id } });
    await this.audit.record({ action: 'template.deleted', entityType: 'Template', entityId: id, summary: `Deleted template ${t.name}`, before: { code: t.code } });
  }

  /** Renders a template for its channel. Documents come back as a full HTML page. */
  renderTemplate(t: Pick<Template, 'channel' | 'name' | 'subject' | 'body'>, ctx: TemplateContext, branding: TenantBranding = {}): Rendered {
    const tenantName = String((ctx.tenant as { name?: string } | undefined)?.name ?? '');
    if (t.channel === 'DOCUMENT') {
      const r = render(t.body, ctx, { html: true });
      const layout = {
        header: branding.documentHeader ? render(branding.documentHeader, ctx, { html: true }).output : undefined,
        footer: branding.documentFooter ? render(branding.documentFooter, ctx, { html: true }).output : undefined,
      };
      return { body: r.output, html: documentShell(r.output, t.name, tenantName, layout), missing: r.missing };
    }
    const body = render(t.body, ctx, { html: false });
    if (t.channel === 'EMAIL') {
      const subject = render(t.subject ?? '', ctx, { html: false });
      return { subject: subject.output, body: body.output, html: textToHtml(body.output), missing: [...new Set([...subject.missing, ...body.missing])] };
    }
    return { body: body.output, missing: body.missing };
  }

  async preview(dto: PreviewDto, existing?: Template) {
    const t = {
      channel: dto.channel ?? existing?.channel ?? 'DOCUMENT',
      name: existing?.name ?? 'Preview',
      subject: dto.subject ?? existing?.subject ?? null,
      body: dto.body ?? existing?.body ?? '',
    };
    const ctx = { ...sampleContext(), ...(dto.context ?? {}) };
    return { ...this.renderTemplate(t, ctx, await this.tenants.branding()), variables: variablesIn(`${t.subject ?? ''} ${t.body}`) };
  }

  /** HTML → PDF through Gotenberg (Chromium). Returns null when no converter is configured. */
  async toPdf(html: string): Promise<Buffer | null> {
    if (!config.GOTENBERG_URL) return null;
    const form = new FormData();
    form.append('files', new Blob([html], { type: 'text/html' }), 'index.html');
    form.append('preferCssPageSize', 'true');
    form.append('printBackground', 'true');
    const res = await fetch(`${config.GOTENBERG_URL}/forms/chromium/convert/html`, { method: 'POST', body: form, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`PDF conversion failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    return Buffer.from(await res.arrayBuffer());
  }
}

@Controller('templates')
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  @RequirePermissions('templates.view')
  list(@Query() q: TemplateQuery) {
    return this.templates.list(q);
  }

  @Get('variables')
  @RequirePermissions('templates.view')
  variables() {
    return { variables: BASE_VARIABLES.map(({ path, description }) => ({ path, description })), filters: ['date', 'datetime', 'upper', 'lower', 'money', 'yesno'] };
  }

  @Post('preview')
  @HttpCode(200)
  @RequirePermissions('templates.view')
  preview(@Body() dto: PreviewDto) {
    return this.templates.preview(dto);
  }

  @Get(':id')
  @RequirePermissions('templates.view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.templates.get(id);
  }

  @Post()
  @RequirePermissions('templates.manage')
  create(@Body() dto: TemplateDto) {
    return this.templates.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('templates.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTemplateDto) {
    return this.templates.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('templates.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.templates.remove(id);
  }
}

@Module({ imports: [TenantsModule], controllers: [TemplatesController], providers: [TemplatesService], exports: [TemplatesService] })
export class TemplatesModule {}
