import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Patch } from '@nestjs/common';
import { Prisma, type Tenant } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import type { NextFunction, Request, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { Public, RequirePermissions } from '../common/decorators';
import { currentContext, requireTenantId } from '../common/request-context';
import { config } from '../config/config';
import { PlatformPrisma, PrismaService } from '../prisma/prisma.service';
import { DEFAULT_CALENDAR, WorkCalendar } from './calendar';

export interface TenantSettings {
  timezone: string;
  workdays: number[];
  dayStart: string;
  dayEnd: string;
}

/** Email sender and document layout (Settings → Email configuration, Header/Footer). */
export interface TenantBranding {
  /** Display name on outgoing email; the address stays MAIL_FROM's. */
  mailFromName?: string;
  mailReplyTo?: string;
  /** HTML at the top and bottom of every generated document. Empty = the built-in layout. */
  documentHeader?: string;
  documentFooter?: string;
}

const BRANDING_KEYS = ['mailFromName', 'mailReplyTo', 'documentHeader', 'documentFooter'] as const;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateTenantDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(0, 120) nameAr?: string;
  @IsOptional() @IsString() @IsIn(Intl.supportedValuesOf('timeZone')) timezone?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) workdays?: number[];
  @IsOptional() @Matches(HHMM) dayStart?: string;
  @IsOptional() @Matches(HHMM) dayEnd?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(0, 80) @Matches(/^[^<>"\r\n]*$/, { message: 'The sender name cannot contain < > " or line breaks' }) mailFromName?: string;
  @IsOptional() @Transform(trim) @ValidateIf((_, v) => v !== '') @IsEmail() mailReplyTo?: string;
  @IsOptional() @IsString() @Length(0, 5000) documentHeader?: string;
  @IsOptional() @IsString() @Length(0, 5000) documentFooter?: string;
}

const CACHE_MS = 30_000;

/** Finds the tenant for a request and holds each tenant's working calendar. */
@Injectable()
export class TenantsService {
  private byHost = new Map<string, { tenant: Tenant | null; at: number }>();
  private calendars = new Map<string, { cal: WorkCalendar; at: number }>();

  constructor(private readonly platform: PlatformPrisma, private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Tenant for a host name; falls back to DEFAULT_TENANT_CODE when no tenant claims the host. */
  async resolveHost(host: string): Promise<Tenant | null> {
    const key = host.toLowerCase();
    const hit = this.byHost.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.tenant;
    let tenant = await this.platform.tenant.findFirst({ where: { domains: { has: key }, status: 'ACTIVE' } });
    if (!tenant && config.DEFAULT_TENANT_CODE) {
      tenant = await this.platform.tenant.findFirst({ where: { code: config.DEFAULT_TENANT_CODE, status: 'ACTIVE' } });
    }
    this.byHost.set(key, { tenant, at: Date.now() });
    return tenant;
  }

  /**
   * Express middleware: puts the request's tenant in the request context. When the host is one of the
   * tenant's own domains, that host is also the origin for sign-in redirects; otherwise ADMIN_URL is.
   */
  middleware() {
    return (req: Request, _res: Response, next: NextFunction) => {
      const hostname = (req.hostname || '').toLowerCase();
      this.resolveHost(hostname)
        .then((t) => {
          const ctx = currentContext();
          if (ctx && t) {
            ctx.tenantId = t.id;
            ctx.origin = t.domains.includes(hostname) ? `${req.protocol}://${req.host}` : config.ADMIN_URL;
          }
          next();
        })
        .catch(next);
    };
  }

  /** Origin for links in emails and documents, made outside a request. */
  static originOf(t: Pick<Tenant, 'domains'>): string {
    const host = t.domains[0];
    return !host || host === 'localhost' || host === '127.0.0.1' ? config.ADMIN_URL : `https://${host}`;
  }

  settingsOf(t: Pick<Tenant, 'settings'>): TenantSettings {
    const s = (t.settings as Partial<TenantSettings> | null) ?? {};
    return { timezone: s.timezone ?? DEFAULT_CALENDAR.timezone, workdays: s.workdays ?? DEFAULT_CALENDAR.workdays, dayStart: s.dayStart ?? DEFAULT_CALENDAR.dayStart, dayEnd: s.dayEnd ?? DEFAULT_CALENDAR.dayEnd };
  }

  brandingOf(t: Pick<Tenant, 'settings'>): TenantBranding {
    const s = (t.settings as Record<string, unknown> | null) ?? {};
    return Object.fromEntries(BRANDING_KEYS.filter((k) => typeof s[k] === 'string' && s[k]).map((k) => [k, s[k]])) as TenantBranding;
  }

  /** Branding of the tenant in context (email sender, document header and footer). */
  async branding(): Promise<TenantBranding> {
    const t = await this.platform.tenant.findUnique({ where: { id: requireTenantId() } });
    return t ? this.brandingOf(t) : {};
  }

  async current() {
    const t = await this.platform.tenant.findUnique({ where: { id: requireTenantId() } });
    if (!t) throw new NotFoundException('Tenant not found');
    return { id: t.id, code: t.code, name: t.name, nameAr: t.nameAr, domains: t.domains, ...this.settingsOf(t), ...this.brandingOf(t) };
  }

  async update(dto: UpdateTenantDto) {
    const before = await this.current();
    const raw = await this.platform.tenant.findUniqueOrThrow({ where: { id: before.id } });
    // Keep every other key in settings (seed version, initial processes ...).
    const settings: Record<string, unknown> = { ...((raw.settings as Record<string, unknown> | null) ?? {}), ...this.settingsOf(raw), ...pick(dto, ['timezone', 'workdays', 'dayStart', 'dayEnd']) };
    for (const junk of ['id', 'code', 'name', 'nameAr', 'domains']) delete settings[junk];
    for (const k of BRANDING_KEYS) {
      if (dto[k] === undefined) continue;
      if (dto[k]) settings[k] = dto[k];
      else delete settings[k];
    }
    if (String(settings.dayEnd) <= String(settings.dayStart)) throw new BadRequestException('The working day must end after it starts');
    await this.platform.tenant.update({
      where: { id: before.id },
      data: { name: dto.name ?? undefined, nameAr: dto.nameAr === undefined ? undefined : dto.nameAr || null, settings: { ...settings, workdays: [...new Set(settings.workdays as number[])].sort() } as Prisma.InputJsonValue },
    });
    this.calendars.delete(before.id);
    const after = await this.current();
    await this.audit.record({ action: 'tenant.updated', entityType: 'Tenant', entityId: before.id, summary: 'Updated organisation settings', before, after });
    return after;
  }

  /** Working calendar with holidays from the "holiday" master, cached briefly. */
  async calendar(): Promise<WorkCalendar> {
    const tenantId = requireTenantId();
    const hit = this.calendars.get(tenantId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.cal;
    const t = await this.platform.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const rows = await this.prisma.masterItem.findMany({ where: { typeKey: 'holiday', active: true }, select: { attributes: true } });
    const holidays = new Set<string>();
    for (const r of rows) {
      const a = r.attributes as { date?: string; endDate?: string };
      if (!a.date) continue;
      let d = a.date;
      const end = a.endDate && a.endDate >= a.date ? a.endDate : a.date;
      for (let i = 0; i < 60 && d <= end; i++) {
        holidays.add(d);
        d = new Date(new Date(`${d}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
      }
    }
    const cal = { ...this.settingsOf(t), holidays };
    this.calendars.set(tenantId, { cal, at: Date.now() });
    return cal;
  }

  invalidateCalendar() {
    const id = currentContext()?.tenantId;
    if (id) this.calendars.delete(id);
  }
}

function pick<T extends object, K extends keyof T>(o: T, keys: K[]): Partial<Pick<T, K>> {
  const out: Partial<Pick<T, K>> = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
}

@Controller('tenant')
export class TenantController {
  constructor(private readonly tenants: TenantsService) {}

  /** Name of the tenant for this host, shown on the sign-in page. */
  @Public()
  @Get('public')
  async publicInfo() {
    const id = currentContext()?.tenantId;
    if (!id) throw new NotFoundException('No free zone is set up for this address');
    const t = await this.tenants.current();
    return { code: t.code, name: t.name, nameAr: t.nameAr };
  }

  @Get()
  current() {
    return this.tenants.current();
  }

  @Patch()
  @RequirePermissions('settings.manage')
  update(@Body() dto: UpdateTenantDto) {
    return this.tenants.update(dto);
  }
}

@Module({ controllers: [TenantController], providers: [TenantsService], exports: [TenantsService] })
export class TenantsModule {}
