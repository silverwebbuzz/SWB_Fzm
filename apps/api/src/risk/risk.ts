import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, Param, ParseEnumPipe, Post, Put } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsIn, IsObject, IsOptional, IsUUID } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../common/decorators';
import { requireTenantId } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { defaultRiskConfig, FACTORS, Level, LEVELS, maxLevel, RISK_SUBJECTS, RiskConfig, riskConfigSchema, RiskSubject, SCREENING, screeningLevel, scoreRisk } from './model';

class CalculateDto {
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) countryIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) activityIds?: string[];
  @IsOptional() @IsUUID() legalFormId?: string;
  @IsOptional() @IsUUID() nationalityId?: string;
  @IsOptional() @IsUUID() designationId?: string;
  @IsOptional() @IsIn(LEVELS) sponsor?: Level;
  @IsOptional() @IsIn(SCREENING) screening?: (typeof SCREENING)[number];
}

class SaveDto {
  @IsObject() config: unknown;
}

const subjectPipe = new ParseEnumPipe(Object.fromEntries(RISK_SUBJECTS.map((s) => [s, s])));

/** Company and visa risk configuration, and the calculator that uses it. */
@Injectable()
export class RiskService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async config(subject: RiskSubject): Promise<RiskConfig> {
    const row = await this.prisma.riskConfig.findFirst({ where: { subject } });
    if (!row) return defaultRiskConfig(subject);
    const parsed = riskConfigSchema.safeParse(row.config);
    return parsed.success ? parsed.data : defaultRiskConfig(subject);
  }

  async get(subject: RiskSubject) {
    const row = await this.prisma.riskConfig.findFirst({ where: { subject }, select: { updatedAt: true } });
    return { subject, config: await this.config(subject), factors: FACTORS[subject], isDefault: !row, updatedAt: row?.updatedAt ?? null };
  }

  async save(subject: RiskSubject, input: unknown) {
    const parsed = riskConfigSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => i.message));
    const known = new Set(FACTORS[subject].map((f) => f.key));
    const unknown = parsed.data.factors.filter((f) => !known.has(f.key));
    if (unknown.length) throw new BadRequestException(`Unknown factor(s): ${unknown.map((f) => f.key).join(', ')}`);
    const before = await this.config(subject);
    const config = parsed.data as unknown as Prisma.InputJsonValue;
    const existing = await this.prisma.riskConfig.findFirst({ where: { subject } });
    if (existing) await this.prisma.riskConfig.update({ where: { id: existing.id }, data: { config } });
    else await this.prisma.riskConfig.create({ data: { tenantId: requireTenantId(), subject, config } });
    await this.audit.record({ action: 'risk.updated', entityType: 'RiskConfig', entityId: subject, summary: `Updated ${subject.toLowerCase()} risk configuration`, before, after: parsed.data });
    return this.get(subject);
  }

  /** Risk level of master items: null for items without one. */
  private async levels(typeKey: string, ids: string[]): Promise<(Level | null)[]> {
    if (!ids.length) return [];
    const items = await this.prisma.masterItem.findMany({ where: { typeKey, id: { in: ids } }, select: { attributes: true } });
    if (items.length !== new Set(ids).size) throw new BadRequestException(`Some ${typeKey.replace('_', ' ')} items were not found`);
    return items.map((i) => {
      const l = (i.attributes as { riskLevel?: string }).riskLevel;
      return (LEVELS as readonly string[]).includes(l ?? '') ? (l as Level) : null;
    });
  }

  async calculate(subject: RiskSubject, dto: CalculateDto) {
    const config = await this.config(subject);
    const levels: Record<string, Level | null | undefined> = {};
    const fromItems = async (factor: string, type: string, ids?: string[]) => {
      if (!ids?.length) return;
      const l = await this.levels(type, ids);
      // Unrated items count at the configured level; with IGNORE only rated items count.
      levels[factor] = maxLevel(l.map((x) => x ?? (config.unrated === 'IGNORE' ? null : config.unrated)));
    };
    if (subject === 'COMPANY') {
      await fromItems('country', 'country', dto.countryIds);
      await fromItems('activity', 'activity', dto.activityIds);
      await fromItems('legal_form', 'legal_form', dto.legalFormId ? [dto.legalFormId] : undefined);
    } else {
      await fromItems('nationality', 'country', dto.nationalityId ? [dto.nationalityId] : undefined);
      await fromItems('designation', 'designation', dto.designationId ? [dto.designationId] : undefined);
      if (dto.sponsor) levels.sponsor = dto.sponsor;
    }
    if (dto.screening) levels.screening = screeningLevel[dto.screening];
    return scoreRisk(config, levels);
  }
}

@Controller('risk')
export class RiskController {
  constructor(private readonly risk: RiskService) {}

  @Get(':subject')
  @RequirePermissions('risk.view')
  get(@Param('subject', subjectPipe) subject: RiskSubject) {
    return this.risk.get(subject);
  }

  @Put(':subject')
  @RequirePermissions('risk.manage')
  save(@Param('subject', subjectPipe) subject: RiskSubject, @Body() dto: SaveDto) {
    return this.risk.save(subject, dto.config);
  }

  @Post(':subject/calculate')
  @HttpCode(200)
  @RequirePermissions('risk.view')
  calculate(@Param('subject', subjectPipe) subject: RiskSubject, @Body() dto: CalculateDto) {
    return this.risk.calculate(subject, dto);
  }
}

@Module({ controllers: [RiskController], providers: [RiskService], exports: [RiskService] })
export class RiskModule {}
