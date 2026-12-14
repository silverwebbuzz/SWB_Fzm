import { Body, Controller, Get, Injectable, Patch } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../common/decorators';
import { requireTenantId } from '../common/request-context';
import { PlatformPrisma } from '../prisma/prisma.service';

/**
 * Business rules (Settings → Business rules). Every number, period and yes/no rule of the corporate services
 * lives here with a default, so each free zone can change it without code. Stored under `settings.rules`.
 */
export const AMENDMENT_TYPES = ['NAME', 'ACTIVITIES', 'SHAREHOLDERS', 'DIRECTORS', 'MANAGER', 'CAPITAL', 'ADDRESS', 'UBO'] as const;
export const SECURITY_ROLES = ['SHAREHOLDER', 'UBO', 'DIRECTOR', 'MANAGER', 'SECRETARY'] as const;
export const LIQUIDATION_CLEARANCES = ['INVOICES_PAID', 'VISAS_CANCELLED', 'ESTABLISHMENT_CARD_CANCELLED', 'LEASE_ENDED', 'BANK_LETTER'] as const;
export const LETTER_TYPES = ['GOOD_STANDING', 'INCUMBENCY', 'NOC_GENERAL', 'NOC_BANK', 'NOC_VISA'] as const;
export const FORMATION_TYPES = ['STANDARD', 'FAWRI', 'REDOMICILIATION'] as const;
export const NAME_TRANSLATIONS = ['DIRECT', 'PHONETIC', 'OWN'] as const;

export const DEFAULT_FORMATION_TERMS = [
  'I confirm that the information and documents in this application are true, complete and current.',
  'I understand that the free zone may ask for more information or documents, and may reject the application if it does not meet its rules or the law of the UAE.',
  'I understand that fees paid are refunded only as the refund policy allows.',
  'I agree that the company, its shareholders, managers and directors will follow the rules and regulations of the free zone once the licence is issued.',
  'I consent to the free zone checking the people named in this application with the relevant authorities.',
].join('\n\n');

export const DEFAULT_FORMATION_TERMS_AR = [
  'أؤكد أن المعلومات والمستندات الواردة في هذا الطلب صحيحة وكاملة وحديثة.',
  'أدرك أن المنطقة الحرة قد تطلب معلومات أو مستندات إضافية، وقد ترفض الطلب إذا لم يستوفِ أنظمتها أو قوانين دولة الإمارات.',
  'أدرك أن الرسوم المدفوعة لا تُسترد إلا وفق سياسة الاسترداد.',
  'أوافق على أن تلتزم الشركة ومساهموها ومديروها وأعضاء مجلس إدارتها بأنظمة المنطقة الحرة ولوائحها بعد إصدار الرخصة.',
  'أوافق على أن تتحقق المنطقة الحرة من الأشخاص المذكورين في هذا الطلب لدى الجهات المختصة.',
].join('\n\n');

export interface BusinessRules {
  requests: {
    /** Fast-tracked requests get this share of each task's SLA (50 = half the time). */
    fastTrackSlaPercent: number;
    /** Customers may ask to cancel a submitted request from the portal. */
    customerCanRequestCancellation: boolean;
    /** Staff must give a reason when they reopen a stage, put a task on hold or update answers. */
    reasonRequired: boolean;
    /** Longest "do later" a task can be deferred, in days. */
    maxDeferDays: number;
  };
  renewal: {
    /** Reminder emails this many days before the licence expires. */
    reminderDays: number[];
    /** Days after expiry before the licence is treated as expired (renewal still allowed, with late fees). */
    graceDays: number;
    /** Fee item (Masters → Fees) charged as the late fee. */
    lateFeeCode: string;
    /** How the late fee repeats after expiry. */
    lateFeeEvery: 'MONTH' | 'DAY' | 'ONCE';
    /** Renewal terms a customer can choose, in years. */
    termYears: number[];
    /** How early renewal opens, in days before expiry. */
    opensDaysBeforeExpiry: number;
    /** While expired (after grace) the company cannot start other services. */
    blockServicesWhenExpired: boolean;
  };
  amendments: {
    enabledTypes: string[];
    /** Only one amendment can be open for a company at a time. */
    oneOpenAtATime: boolean;
    /** New people in these roles go through security approval. */
    securityApprovalFor: string[];
  };
  liquidation: {
    /** Public notice period before final deregistration, in days. */
    noticeDays: number;
    /** What must be cleared before deregistration. */
    clearances: string[];
  };
  letters: {
    /** Letter types customers can request. */
    enabledTypes: string[];
    /** Issued straight away without a staff check. */
    instantTypes: string[];
  };
  priceMatrix: {
    /** PRICE_PER_FEE: a company can have its own price for any fee. DISCOUNT_PERCENT: one discount on all fees. */
    mode: 'PRICE_PER_FEE' | 'DISCOUNT_PERCENT';
  };
  inspections: {
    /** REQUEST_ONLY: starting an inspection opens an inspection request; full enforcement comes later. */
    mode: 'REQUEST_ONLY';
  };
  formation: {
    /** Formation types customers can choose on the first step of the company formation wizard. */
    formationTypes: string[];
    /** How many preferred company names the customer must give (1 to 3). */
    preferredNames: number;
    /** Offer "use a reserved name" (with the name reservation document). */
    allowReservedName: boolean;
    /** Ways of translating the company name the customer can choose. */
    translationMethods: string[];
    /** Most activities one application can choose. */
    maxActivities: number;
    /** Offer "Help me select my business activities" (browse by sector) as well as search. */
    guidedActivitySelection: boolean;
    /** The special (observations) page of each passport must be uploaded too. */
    passportSpecialPageRequired: boolean;
    /** Ask each person whether they visited the UAE, hold a residence visa and are inside the UAE now. */
    immigrationQuestions: boolean;
    /** Terms and conditions the customer accepts before review, in English and Arabic. */
    termsText: string;
    termsTextAr: string;
  };
}

export const DEFAULT_RULES: BusinessRules = {
  requests: { fastTrackSlaPercent: 50, customerCanRequestCancellation: true, reasonRequired: true, maxDeferDays: 90 },
  renewal: { reminderDays: [60, 30, 7], graceDays: 30, lateFeeCode: 'LATE_RENEWAL', lateFeeEvery: 'MONTH', termYears: [1, 2, 3], opensDaysBeforeExpiry: 90, blockServicesWhenExpired: true },
  amendments: { enabledTypes: [...AMENDMENT_TYPES], oneOpenAtATime: true, securityApprovalFor: ['SHAREHOLDER', 'UBO', 'DIRECTOR'] },
  liquidation: { noticeDays: 45, clearances: ['INVOICES_PAID', 'VISAS_CANCELLED', 'ESTABLISHMENT_CARD_CANCELLED'] },
  letters: { enabledTypes: ['GOOD_STANDING', 'INCUMBENCY', 'NOC_GENERAL'], instantTypes: ['GOOD_STANDING', 'INCUMBENCY'] },
  priceMatrix: { mode: 'PRICE_PER_FEE' },
  inspections: { mode: 'REQUEST_ONLY' },
  formation: {
    formationTypes: [...FORMATION_TYPES], preferredNames: 3, allowReservedName: true, translationMethods: [...NAME_TRANSLATIONS],
    maxActivities: 10, guidedActivitySelection: true, passportSpecialPageRequired: false, immigrationQuestions: true, termsText: DEFAULT_FORMATION_TERMS, termsTextAr: DEFAULT_FORMATION_TERMS_AR,
  },
};

/** Stored rules merged over the defaults, group by group and key by key (new keys get their default). */
export function rulesOf(settings: Prisma.JsonValue | null): BusinessRules {
  const stored = ((settings as Record<string, unknown> | null)?.rules ?? {}) as Partial<Record<keyof BusinessRules, Record<string, unknown>>>;
  const out = structuredClone(DEFAULT_RULES) as unknown as Record<string, Record<string, unknown>>;
  for (const [group, values] of Object.entries(stored)) {
    if (!out[group] || !values || typeof values !== 'object') continue;
    for (const [k, v] of Object.entries(values)) if (k in out[group] && v !== undefined && v !== null) out[group][k] = v;
  }
  return out as unknown as BusinessRules;
}

class RequestRulesDto {
  @IsOptional() @IsInt() @Min(10) @Max(100) fastTrackSlaPercent?: number;
  @IsOptional() @IsBoolean() customerCanRequestCancellation?: boolean;
  @IsOptional() @IsBoolean() reasonRequired?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(365) maxDeferDays?: number;
}
class RenewalRulesDto {
  @IsOptional() @IsArray() @ArrayMaxSize(6) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) @Max(365, { each: true }) reminderDays?: number[];
  @IsOptional() @IsInt() @Min(0) @Max(365) graceDays?: number;
  @IsOptional() @IsString() @Matches(/^[A-Z0-9_]{2,40}$/, { message: 'Use the fee code from Masters → Fees' }) lateFeeCode?: string;
  @IsOptional() @IsIn(['MONTH', 'DAY', 'ONCE']) lateFeeEvery?: 'MONTH' | 'DAY' | 'ONCE';
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) @Max(10, { each: true }) termYears?: number[];
  @IsOptional() @IsInt() @Min(1) @Max(365) opensDaysBeforeExpiry?: number;
  @IsOptional() @IsBoolean() blockServicesWhenExpired?: boolean;
}
class AmendmentRulesDto {
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(AMENDMENT_TYPES, { each: true }) enabledTypes?: string[];
  @IsOptional() @IsBoolean() oneOpenAtATime?: boolean;
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(SECURITY_ROLES, { each: true }) securityApprovalFor?: string[];
}
class LiquidationRulesDto {
  @IsOptional() @IsInt() @Min(0) @Max(365) noticeDays?: number;
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(LIQUIDATION_CLEARANCES, { each: true }) clearances?: string[];
}
class LetterRulesDto {
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(LETTER_TYPES, { each: true }) enabledTypes?: string[];
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(LETTER_TYPES, { each: true }) instantTypes?: string[];
}
class PriceMatrixRulesDto {
  @IsOptional() @IsIn(['PRICE_PER_FEE', 'DISCOUNT_PERCENT']) mode?: 'PRICE_PER_FEE' | 'DISCOUNT_PERCENT';
}
class FormationRulesDto {
  @IsOptional() @IsArray() @ArrayMinSize(1, { message: 'Offer at least one formation type' }) @ArrayUnique() @IsIn(FORMATION_TYPES, { each: true }) formationTypes?: string[];
  @IsOptional() @IsInt() @Min(1) @Max(3) preferredNames?: number;
  @IsOptional() @IsBoolean() allowReservedName?: boolean;
  @IsOptional() @IsArray() @ArrayMinSize(1, { message: 'Offer at least one way to translate the name' }) @ArrayUnique() @IsIn(NAME_TRANSLATIONS, { each: true }) translationMethods?: string[];
  @IsOptional() @IsInt() @Min(1) @Max(30) maxActivities?: number;
  @IsOptional() @IsBoolean() guidedActivitySelection?: boolean;
  @IsOptional() @IsBoolean() passportSpecialPageRequired?: boolean;
  @IsOptional() @IsBoolean() immigrationQuestions?: boolean;
  @IsOptional() @IsString() @MinLength(20) @MaxLength(10000) termsText?: string;
  @IsOptional() @IsString() @MinLength(20) @MaxLength(10000) termsTextAr?: string;
}
class InspectionRulesDto {
  @IsOptional() @IsIn(['REQUEST_ONLY']) mode?: 'REQUEST_ONLY';
}

export class UpdateRulesDto {
  @IsOptional() @ValidateNested() @Type(() => RequestRulesDto) requests?: RequestRulesDto;
  @IsOptional() @ValidateNested() @Type(() => RenewalRulesDto) renewal?: RenewalRulesDto;
  @IsOptional() @ValidateNested() @Type(() => AmendmentRulesDto) amendments?: AmendmentRulesDto;
  @IsOptional() @ValidateNested() @Type(() => LiquidationRulesDto) liquidation?: LiquidationRulesDto;
  @IsOptional() @ValidateNested() @Type(() => LetterRulesDto) letters?: LetterRulesDto;
  @IsOptional() @ValidateNested() @Type(() => PriceMatrixRulesDto) priceMatrix?: PriceMatrixRulesDto;
  @IsOptional() @ValidateNested() @Type(() => InspectionRulesDto) inspections?: InspectionRulesDto;
  @IsOptional() @ValidateNested() @Type(() => FormationRulesDto) formation?: FormationRulesDto;
}

const CACHE_MS = 30_000;

@Injectable()
export class RulesService {
  private cache = new Map<string, { rules: BusinessRules; at: number }>();

  constructor(private readonly platform: PlatformPrisma, private readonly audit: AuditService) {}

  /** Rules of the tenant in context, cached briefly. */
  async get(): Promise<BusinessRules> {
    const id = requireTenantId();
    const hit = this.cache.get(id);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.rules;
    const t = await this.platform.tenant.findUniqueOrThrow({ where: { id }, select: { settings: true } });
    const rules = rulesOf(t.settings);
    this.cache.set(id, { rules, at: Date.now() });
    return rules;
  }

  async update(dto: UpdateRulesDto) {
    const id = requireTenantId();
    const t = await this.platform.tenant.findUniqueOrThrow({ where: { id } });
    const before = rulesOf(t.settings);
    const next = structuredClone(before) as unknown as Record<string, Record<string, unknown>>;
    for (const [group, values] of Object.entries(dto)) {
      if (!values || !next[group]) continue;
      for (const [k, v] of Object.entries(values as object)) if (v !== undefined) next[group][k] = Array.isArray(v) ? [...v].sort((a, b) => (typeof a === 'number' ? b - a : 0)) : v;
    }
    const after = next as unknown as BusinessRules;
    if (after.letters.instantTypes.some((x) => !after.letters.enabledTypes.includes(x))) after.letters.instantTypes = after.letters.instantTypes.filter((x) => after.letters.enabledTypes.includes(x));
    if (!after.renewal.termYears.length) after.renewal.termYears = [1];
    after.formation.formationTypes = FORMATION_TYPES.filter((x) => after.formation.formationTypes.includes(x));
    after.formation.translationMethods = NAME_TRANSLATIONS.filter((x) => after.formation.translationMethods.includes(x));
    after.renewal.termYears.sort((a, b) => a - b);
    await this.platform.tenant.update({ where: { id }, data: { settings: { ...((t.settings as Record<string, unknown>) ?? {}), rules: after } as unknown as Prisma.InputJsonValue } });
    this.cache.delete(id);
    await this.audit.record({ action: 'rules.updated', entityType: 'Tenant', entityId: id, summary: 'Updated business rules', before, after });
    return after;
  }
}

@Controller('tenant/rules')
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @Get()
  get() {
    return this.rules.get().then((rules) => ({ rules, defaults: DEFAULT_RULES, options: { amendmentTypes: AMENDMENT_TYPES, securityRoles: SECURITY_ROLES, clearances: LIQUIDATION_CLEARANCES, letterTypes: LETTER_TYPES, formationTypes: FORMATION_TYPES, nameTranslations: NAME_TRANSLATIONS } }));
  }

  @Patch()
  @RequirePermissions('settings.manage')
  update(@Body() dto: UpdateRulesDto) {
    return this.rules.update(dto);
  }
}
