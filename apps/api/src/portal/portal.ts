import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Logger, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CompanyUserRole, FormationType, Prisma, RequestStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean, IsEmail, IsEnum, IsIn, IsObject, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested,
} from 'class-validator';
import type { Request as ExpressRequest, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { CustomerOidcService } from '../auth/oidc.service';
import { CUSTOMER_SESSION_COOKIE, SessionService } from '../auth/session.service';
import { BillingModule, BillingService } from '../billing/billing';
import { AuthCustomer, CurrentCustomer, CustomerRoute, Public } from '../common/decorators';
import { pageArgs, PageQuery } from '../common/pagination';
import { currentContext, currentOrigin, requireTenantId } from '../common/request-context';
import { safeReturnTo } from '../common/return-to';
import { config } from '../config/config';
import { FilesModule, FilesService } from '../files/files';
import { FormationService } from '../formation/formation';
import { STEPS, StepKey } from '../formation/steps';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformPrisma, PrismaService } from '../prisma/prisma.service';
import { ProcessDefinition } from '../processes/definition';
import { TenantsModule, TenantsService } from '../tenants/tenants';
import { DIAL_CODES } from '../masters/dial-codes';
import { RulesService } from '../tenants/rules';
import { stageOf, WorkflowEngine } from '../workflow/engine';
import { WorkflowModule } from '../workflow/requests';
import { CustomerLoginError, CustomersService } from './customers';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const portalOrigin = () => currentOrigin(config.PORTAL_URL);
const CLOSED: RequestStatus[] = ['COMPLETED', 'REJECTED', 'CANCELLED'];

// ------------------------------------------------------------ DTOs

class PreferencesDto {
  @IsOptional() @IsBoolean() email?: boolean;
  @IsOptional() @IsBoolean() sms?: boolean;
  @IsOptional() @IsBoolean() whatsapp?: boolean;
  @IsOptional() @IsBoolean() marketing?: boolean;
}

class UpdateMeDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 80) firstName?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(1, 80) lastName?: string;
  @IsOptional() @Transform(trim) @Matches(/^(\+?[0-9 ()-]{6,20})?$/, { message: 'Enter a valid phone number' }) phone?: string;
  @IsOptional() @IsIn(['en', 'ar']) locale?: string;
  @IsOptional() @ValidateNested() @Type(() => PreferencesDto) preferences?: PreferencesDto;
}

class NewApplicationDto {
  @IsEnum(FormationType) type: FormationType = 'STANDARD';
}

class StepDto {
  @IsObject() data: Record<string, unknown>;
}

class PayDto {
  @IsIn(['CARD', 'BANK_TRANSFER']) method: 'CARD' | 'BANK_TRANSFER';
  @IsOptional() @IsUUID() proofFileId?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) reference?: string;
}

class ActivityQuery extends PageQuery {
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsString() @MaxLength(4000) ids?: string;
}

class RequestQuery extends PageQuery {
  @IsOptional() @IsEnum(RequestStatus) status?: RequestStatus;
  @IsOptional() @IsUUID() companyId?: string;
  @IsOptional() @IsIn(['open', 'closed']) state?: 'open' | 'closed';
}

class InviteDto {
  @Transform(trim) @IsEmail() email: string;
  @IsEnum(CompanyUserRole) role: CompanyUserRole;
}

class CancelRequestDto {
  @Transform(trim) @IsString() @Length(5, 500) reason: string;
}

class EnquiryDto {
  @IsUUID() enquiryTypeId: string;
  @Transform(trim) @IsString() @Length(3, 160) subject: string;
  @Transform(trim) @IsString() @Length(10, 4000) message: string;
}

// ------------------------------------------------------------ queries

const stageLabel = (e: { data: Prisma.JsonValue } | undefined) => (e ? ((e.data as { customerLabel?: string } | null)?.customerLabel ?? null) : null);

/** Read side of the portal: what a customer may see of requests, companies and documents. */
@Injectable()
export class PortalQueries {
  private readonly log = new Logger(PortalQueries.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformPrisma,
    private readonly customers: CustomersService,
    private readonly tenants: TenantsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly rules: RulesService,
  ) {}

  /** Requests the customer raised, or of companies they belong to. */
  private async requestScope(customer: AuthCustomer): Promise<Prisma.RequestWhereInput> {
    const companies = (await this.customers.memberships(customer.id)).map((m) => m.companyId);
    return { status: { not: 'DRAFT' }, OR: [{ customerId: customer.id }, ...(companies.length ? [{ companyId: { in: companies } }] : [])] };
  }

  private label(def: ProcessDefinition, stageKey: string | null, status: RequestStatus) {
    const stage = stageOf(def, stageKey);
    if (status === 'NEED_MORE_INFO') return 'Action needed';
    return stage?.customerLabel ?? stage?.name ?? status;
  }

  async requests(q: RequestQuery, customer: AuthCustomer) {
    const where: Prisma.RequestWhereInput = {
      AND: [
        await this.requestScope(customer),
        q.status ? { status: q.status } : {},
        q.state === 'open' ? { status: { notIn: CLOSED } } : q.state === 'closed' ? { status: { in: CLOSED } } : {},
        q.companyId ? { companyId: q.companyId } : {},
        q.search ? { OR: [{ number: { contains: q.search, mode: 'insensitive' } }, { service: { name: { contains: q.search, mode: 'insensitive' } } }, { company: { name: { contains: q.search, mode: 'insensitive' } } }] } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.request.findMany({
        where, orderBy: { updatedAt: 'desc' }, ...pageArgs(q),
        select: { id: true, number: true, status: true, stageKey: true, submittedAt: true, closedAt: true, updatedAt: true, service: { select: { name: true, nameAr: true, category: true } }, company: { select: { id: true, name: true } }, processVersion: { select: { definition: true } } },
      }),
      this.prisma.request.count({ where }),
    ]);
    return {
      items: rows.map(({ processVersion, ...r }) => ({ ...r, statusLabel: this.label(processVersion.definition as unknown as ProcessDefinition, r.stageKey, r.status) })),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  async request(id: string, customer: AuthCustomer) {
    const r = await this.prisma.request.findFirst({
      where: { AND: [{ id }, await this.requestScope(customer)] },
      include: { service: { select: { name: true, nameAr: true, category: true } }, company: { select: { id: true, name: true, status: true, licenceNumber: true } }, processVersion: { select: { definition: true } }, documents: { where: { revokedAt: null }, orderBy: { createdAt: 'asc' } } },
    });
    if (!r) throw new NotFoundException('Request not found');
    const def = r.processVersion.definition as unknown as ProcessDefinition;
    const events = await this.prisma.requestEvent.findMany({ where: { requestId: id, public: true }, orderBy: { at: 'desc' }, take: 200 });
    const invoices = await this.prisma.invoice.findMany({ where: { requestId: id, status: { not: 'CANCELLED' } }, orderBy: { issuedAt: 'desc' }, select: { id: true, number: true, status: true, total: true, invoiceFileId: true, receiptFileId: true, payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, method: true, reviewNote: true } } } });
    const app = r.source === 'FORMATION' ? await this.prisma.formationApplication.findFirst({ where: { requestId: id }, select: { id: true, customerId: true } }) : null;
    const unpaid = invoices.find((i) => i.status === 'UNPAID');
    const lastReturn = r.status === 'NEED_MORE_INFO' ? events.find((e) => e.type === 'returned') : undefined;
    // Customer-facing progress: the distinct customer labels of the work stages, in order.
    const labels: string[] = [];
    for (const s of def.stages.filter((x) => x.type === 'WORK')) {
      const l = s.customerLabel ?? s.name;
      if (!labels.includes(l)) labels.push(l);
    }
    const current = stageOf(def, r.stageKey);
    const cancellable = (await this.rules.get()).requests.customerCanRequestCancellation && r.customerId === customer.id && ['IN_PROGRESS', 'NEED_MORE_INFO'].includes(r.status) && !r.cancelRequestedAt;
    return {
      id: r.id, number: r.number, status: r.status, statusLabel: this.label(def, r.stageKey, r.status), source: r.source,
      service: r.service, company: r.company, submittedAt: r.submittedAt, closedAt: r.closedAt, createdAt: r.createdAt,
      progress: { labels, current: current?.type === 'WORK' ? current.customerLabel ?? current.name : null },
      returnedComment: lastReturn ? ((lastReturn.data as { comment?: string } | null)?.comment ?? null) : null,
      documents: r.status === 'COMPLETED' ? r.documents.map((d) => ({ id: d.id, name: d.name, fileId: d.fileId, createdAt: d.createdAt, verifyCode: d.verifyCode })) : [],
      invoices,
      cancelRequestedAt: r.cancelRequestedAt, cancelReason: r.cancelReason,
      applicationId: app && app.customerId === customer.id ? app.id : null,
      events: events
        // Several back-office stages can share one customer label: show the change of label once.
        .filter((e, i) => e.type !== 'stage_entered' || stageLabel(e) !== stageLabel(events.slice(i + 1).find((x) => x.type === 'stage_entered')))
        .map((e) => ({
          id: e.id.toString(), at: e.at, type: e.type,
          summary: e.type === 'stage_entered' ? `Status: ${stageLabel(e) ?? ''}`
            // Staff see the template version and missing variables; the customer only needs the document name.
            : e.type === 'document_generated' ? `Document ready: ${/^Generated "(.*)" \(template/.exec(e.summary)?.[1] ?? 'document'}`
            : e.summary,
        })),
      can: {
        amend: r.status === 'NEED_MORE_INFO' && !!app && app.customerId === customer.id && !unpaid,
        pay: !!unpaid && !CLOSED.includes(r.status),
        payInvoiceId: unpaid?.id ?? null,
        cancel: cancellable,
      },
    };
  }

  async companies(customer: AuthCustomer) {
    const ms = await this.customers.memberships(customer.id);
    const rows = await this.prisma.company.findMany({ where: { id: { in: ms.map((m) => m.companyId) } }, orderBy: { createdAt: 'desc' } });
    return rows.map((c) => ({ id: c.id, name: c.name, status: c.status, licenceNumber: c.licenceNumber, issueDate: c.issueDate, expiryDate: c.expiryDate, role: ms.find((m) => m.companyId === c.id)?.role }));
  }

  async company(id: string, customer: AuthCustomer) {
    const role = await this.customers.requireMember(id, customer);
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id }, include: { people: { orderBy: { sortOrder: 'asc' } }, activities: true } });
    const ids = [c.legalFormId, c.packageId, ...c.activities.map((a) => a.activityId), ...c.people.map((p) => p.countryId)].filter((x): x is string => !!x);
    const items = await this.prisma.masterItem.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, nameAr: true, code: true } });
    const docs = await this.prisma.generatedDocument.findMany({ where: { revokedAt: null, request: { companyId: id, status: 'COMPLETED' } }, orderBy: { createdAt: 'desc' }, include: { request: { select: { number: true } } } });
    return {
      id: c.id, name: c.name, nameAr: c.nameAr, status: c.status, role, licenceNumber: c.licenceNumber, licenceType: c.licenceType, issueDate: c.issueDate, expiryDate: c.expiryDate,
      formationType: c.formationType, shareCapital: c.shareCapital, shareCount: c.shareCount, visaQuota: c.visaQuota, establishmentCard: c.establishmentCard,
      officeType: c.officeType, email: c.email, phone: c.phone, address: c.address,
      legalForm: items.find((i) => i.id === c.legalFormId) ?? null, package: items.find((i) => i.id === c.packageId) ?? null,
      activities: c.activities.map((a) => ({ ...items.find((i) => i.id === a.activityId), isPrimary: a.isPrimary })),
      people: c.people.map((p) => ({
        id: p.id, roles: p.roles, kind: p.kind, name: p.kind === 'CORPORATE' ? p.corporateName : `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim(),
        country: items.find((i) => i.id === p.countryId)?.name ?? null, sharePercent: p.sharePercent === null ? null : Number(p.sharePercent),
      })),
      documents: docs.map((d) => ({ id: d.id, name: d.name, fileId: d.fileId, createdAt: d.createdAt, requestNumber: d.request.number, verifyCode: d.verifyCode })),
    };
  }

  async dashboard(customer: AuthCustomer, formation: FormationService) {
    const [applications, companies, requests, invoices, open] = await Promise.all([
      formation.list(customer),
      this.companies(customer),
      this.requests(Object.assign(new RequestQuery(), { page: 1, pageSize: 5 }), customer),
      this.prisma.invoice.findMany({ where: { customerId: customer.id, status: 'UNPAID' }, orderBy: { issuedAt: 'desc' }, take: 5, select: { id: true, number: true, total: true, applicationId: true, requestId: true, issuedAt: true } }),
      formation.service(),
    ]);
    const scope = await this.requestScope(customer);
    const [openCount, actionCount] = await Promise.all([
      this.prisma.request.count({ where: { AND: [scope, { status: { notIn: CLOSED } }] } }),
      this.prisma.request.count({ where: { AND: [scope, { status: 'NEED_MORE_INFO' }] } }),
    ]);
    return {
      formationOpen: !!open,
      applications: applications.filter((a) => a.status === 'DRAFT' || a.status === 'AWAITING_PAYMENT'),
      companies, recentRequests: requests.items, unpaidInvoices: invoices, counts: { openRequests: openCount, actionNeeded: actionCount, companies: companies.length },
    };
  }

  async activities(q: ActivityQuery) {
    const ids = q.ids ? q.ids.split(',').filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 50) : undefined;
    const where: Prisma.MasterItemWhereInput = {
      typeKey: 'activity', active: true,
      id: ids ? { in: ids } : undefined,
      OR: q.search ? [{ name: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search, mode: 'insensitive' } }, { nameAr: { contains: q.search, mode: 'insensitive' } }] : undefined,
      ...(q.categoryId ? { attributes: { path: ['categoryId'], equals: q.categoryId } } : {}),
    };
    const [rows, total, cats, authorities, divisions] = await Promise.all([
      this.prisma.masterItem.findMany({ where, orderBy: [{ code: 'asc' }, { name: 'asc' }], ...pageArgs(q) }),
      this.prisma.masterItem.count({ where }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'activity_category', active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, nameAr: true } }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'approval_authority' }, select: { id: true, name: true, code: true } }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'division' }, select: { id: true, code: true, name: true, nameAr: true } }),
    ]);
    return {
      items: rows.map((r) => {
        const a = r.attributes as { categoryId?: string; divisionId?: string; licenceType?: string; approvalAuthorityId?: string; description?: string; notOnline?: boolean };
        const auth = authorities.find((x) => x.id === a.approvalAuthorityId);
        return {
          id: r.id, code: r.code, name: r.name, nameAr: r.nameAr, licenceType: a.licenceType ?? null, category: cats.find((c) => c.id === a.categoryId) ?? null,
          division: divisions.find((d) => d.id === a.divisionId) ?? null, approval: auth && auth.code !== 'NONE' ? auth.name : null, description: a.description ?? null, notOnline: a.notOnline === true,
        };
      }),
      categories: cats, total, page: q.page, pageSize: q.pageSize,
    };
  }

  async countries() {
    const rows = await this.prisma.masterItem.findMany({ where: { typeKey: 'country', active: true }, orderBy: { name: 'asc' }, select: { id: true, code: true, name: true, nameAr: true, attributes: true } });
    // Countries made before dial codes were seeded fall back to the standard code of the country.
    return rows.map(({ attributes, ...r }) => ({ ...r, dialCode: ((attributes ?? {}) as { dialCode?: string }).dialCode || DIAL_CODES[r.code] || null }));
  }

  async help() {
    const [faqs, faqCats, tutorials, tutorialCats, enquiryTypes, contacts, billing] = await Promise.all([
      this.prisma.masterItem.findMany({ where: { typeKey: 'faq', active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'faq_category', active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, nameAr: true } }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'tutorial', active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'tutorial_category', active: true }, select: { id: true, name: true, nameAr: true } }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'enquiry_type', active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, nameAr: true } }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'contact_directory', active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.tenants.billing(),
    ]);
    return {
      faqs: faqCats.map((c) => ({
        ...c, items: faqs.filter((f) => (f.attributes as { categoryId?: string }).categoryId === c.id).map((f) => {
          const a = f.attributes as { answer?: string; answerAr?: string };
          return { id: f.id, question: f.name, questionAr: f.nameAr, answer: a.answer ?? '', answerAr: a.answerAr ?? null };
        }),
      })).filter((c) => c.items.length),
      tutorials: tutorials.map((t) => {
        const a = t.attributes as { categoryId?: string; url?: string; description?: string };
        return { id: t.id, name: t.name, nameAr: t.nameAr, url: a.url && /^https?:\/\//.test(a.url) ? a.url : null, description: a.description ?? null, category: tutorialCats.find((c) => c.id === a.categoryId)?.name ?? null };
      }),
      enquiryTypes,
      contacts: contacts.map((c) => ({ id: c.id, name: c.name, ...(c.attributes as object) })),
      bank: { name: billing.bankName ?? null, accountName: billing.bankAccountName ?? null, iban: billing.bankIban ?? null, swift: billing.bankSwift ?? null, trn: billing.trn ?? null },
    };
  }

  /** Sends an enquiry to the team named on the enquiry type (Masters → Enquiry types). */
  async enquiry(dto: EnquiryDto, customer: AuthCustomer) {
    const type = await this.prisma.masterItem.findFirst({ where: { id: dto.enquiryTypeId, typeKey: 'enquiry_type', active: true } });
    if (!type) throw new BadRequestException({ message: 'Choose a topic', fieldErrors: { enquiryTypeId: 'Choose a topic' } });
    const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: requireTenantId() } });
    const to = (type.attributes as { email?: string }).email || this.tenants.brandingOf(tenant).mailReplyTo;
    if (!to) throw new BadRequestException('Enquiries are not set up yet. Please call us.');
    await this.notifications.sendMail({
      to, replyTo: customer.email,
      subject: `[${type.name}] ${dto.subject}`,
      text: `Enquiry from the customer portal\n\nFrom: ${customer.firstName} ${customer.lastName} <${customer.email}>${customer.phone ? `\nPhone: ${customer.phone}` : ''}\nTopic: ${type.name}\n\n${dto.message}`,
    });
    await this.audit.record({ action: 'enquiry.sent', entityType: 'CustomerUser', entityId: customer.id, summary: `Enquiry "${dto.subject}" sent to ${type.name}` });
    return { sent: true };
  }

  /** Public document check behind the QR code: what the document is and whether it is still valid. No personal data. */
  async verify(code: string) {
    const doc = await this.prisma.generatedDocument.findFirst({ where: { verifyCode: code.toUpperCase() }, include: { request: { select: { number: true, status: true, company: { select: { name: true, licenceNumber: true, status: true, expiryDate: true } } } } } });
    if (!doc) throw new NotFoundException('No document has this code');
    const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: requireTenantId() } });
    return {
      code: doc.verifyCode, name: doc.name, issuedAt: doc.createdAt, issuer: tenant.name, sha256: doc.sha256,
      valid: !doc.revokedAt && doc.request.status === 'COMPLETED', revokedAt: doc.revokedAt,
      company: doc.request.company ? { name: doc.request.company.name, licenceNumber: doc.request.company.licenceNumber, status: doc.request.company.status, expiryDate: doc.request.company.expiryDate } : null,
      reference: doc.request.number,
    };
  }
}

// ------------------------------------------------------------ controllers

const KNOWN_LOGIN_ERRORS = new Set(['no_email', 'email_not_verified', 'inactive', 'account_mismatch']);

@Controller('portal/auth')
export class PortalAuthController {
  private readonly log = new Logger(PortalAuthController.name);

  constructor(private readonly oidc: CustomerOidcService, private readonly sessions: SessionService, private readonly customers: CustomersService, private readonly audit: AuditService) {}

  /** Starts sign-in (or sign-up with ?register=1) on the Keycloak customer realm. */
  @Public()
  @Get('login')
  async login(@Query('returnTo') returnTo: string, @Query('register') register: string, @Req() req: ExpressRequest, @Res() res: Response) {
    const locale = req.cookies?.NEXT_LOCALE === 'ar' ? 'ar' : 'en';
    const back = safeReturnTo(returnTo) === '/dashboard' && !returnTo?.startsWith('/dashboard') ? '/' : safeReturnTo(returnTo);
    res.redirect(302, await this.oidc.begin(back, locale, portalOrigin(), { register: register === '1' }));
  }

  @Public()
  @Get('callback')
  async callback(@Query() q: Record<string, string>, @Res() res: Response) {
    const origin = portalOrigin();
    const fail = (code: string) => res.redirect(302, `${origin}/login?error=${encodeURIComponent(code)}`);
    if (q.error) return fail(q.error === 'access_denied' ? 'access_denied' : 'login_failed');
    if (!q.code || !q.state) return fail('login_failed');
    const tenantId = currentContext()?.tenantId;
    if (!tenantId) return fail('login_failed');
    try {
      const { claims, idToken, returnTo } = await this.oidc.complete(q.code, q.state);
      const c = await this.customers.resolveLogin(claims);
      const sid = await this.sessions.create(c.id, tenantId, idToken, 'customer');
      res.cookie(CUSTOMER_SESSION_COOKIE, sid, { httpOnly: true, sameSite: 'lax', secure: config.COOKIE_SECURE, path: '/', maxAge: 24 * 3600 * 1000 });
      res.cookie('NEXT_LOCALE', c.locale, { sameSite: 'lax', secure: config.COOKIE_SECURE, path: '/', maxAge: 365 * 24 * 3600 * 1000 });
      await this.audit.record({ action: 'customer.login', entityType: 'CustomerUser', entityId: c.id, summary: `${c.email} signed in to the portal`, actor: { id: c.id, email: `customer:${c.email}` } });
      return res.redirect(302, `${origin}${returnTo}`);
    } catch (err) {
      if (err instanceof CustomerLoginError) return fail(KNOWN_LOGIN_ERRORS.has(err.code) ? err.code : 'login_failed');
      this.log.warn(`Portal login failed: ${(err as Error).message}`);
      return fail('login_failed');
    }
  }

  @CustomerRoute()
  @Post('logout')
  @HttpCode(200)
  async logout(@CurrentCustomer() customer: AuthCustomer, @Res({ passthrough: true }) res: Response) {
    const session = await this.sessions.destroy(customer.sessionId);
    res.clearCookie(CUSTOMER_SESSION_COOKIE, { path: '/' });
    return { logoutUrl: this.oidc.logoutUrl(portalOrigin(), session?.idToken) };
  }
}

@CustomerRoute()
@Controller('portal')
export class PortalController {
  constructor(
    private readonly queries: PortalQueries,
    private readonly customers: CustomersService,
    private readonly formation: FormationService,
    private readonly billing: BillingService,
    private readonly files: FilesService,
    private readonly engine: WorkflowEngine,
  ) {}

  @Get('me') me(@CurrentCustomer() c: AuthCustomer) { return this.customers.me(c); }
  @Patch('me') updateMe(@CurrentCustomer() c: AuthCustomer, @Body() dto: UpdateMeDto) { return this.customers.updateMe(c, dto); }
  @Get('dashboard') dashboard(@CurrentCustomer() c: AuthCustomer) { return this.queries.dashboard(c, this.formation); }
  @Get('help') help() { return this.queries.help(); }
  @Post('enquiries') @HttpCode(200) enquiry(@Body() dto: EnquiryDto, @CurrentCustomer() c: AuthCustomer) { return this.queries.enquiry(dto, c); }

  // Look-ups for the wizard
  @Get('catalog') catalog() { return this.formation.catalog(); }
  @Get('lookups/activities') activities(@Query() q: ActivityQuery) { return this.queries.activities(q); }
  @Get('lookups/countries') countries() { return this.queries.countries(); }
  @Get('names/check') checkName(@Query('name') name = '', @Query('language') language = 'EN') { return this.formation.checkName(String(name).slice(0, 120), language === 'AR' ? 'AR' : 'EN'); }
  @Get('people/known') knownPeople(@CurrentCustomer() c: AuthCustomer) { return this.formation.knownPeople(c); }

  // Formation applications
  @Get('applications') listApps(@CurrentCustomer() c: AuthCustomer) { return this.formation.list(c); }
  @Post('applications') createApp(@Body() dto: NewApplicationDto, @CurrentCustomer() c: AuthCustomer) { return this.formation.create(c, dto.type); }
  @Get('applications/:id') getApp(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.formation.get(id, c); }
  @Delete('applications/:id') @HttpCode(204) cancelApp(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.formation.cancel(id, c); }

  @Put('applications/:id/steps/:step')
  saveStep(@Param('id', ParseUUIDPipe) id: string, @Param('step') step: string, @Body() dto: StepDto, @CurrentCustomer() c: AuthCustomer) {
    if (!(STEPS as readonly string[]).includes(step)) throw new NotFoundException('Unknown step');
    return this.formation.saveStep(id, step as StepKey, dto.data, c);
  }

  @Post('applications/:id/checkout') @HttpCode(200) checkout(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.formation.checkout(id, c); }
  @Post('applications/:id/reopen') @HttpCode(200) reopen(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.formation.reopen(id, c); }
  @Post('applications/:id/resubmit') @HttpCode(200) resubmit(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.formation.resubmit(id, c); }
  @Post('applications/:id/pay') @HttpCode(200) payApp(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PayDto, @CurrentCustomer() c: AuthCustomer) { return this.formation.pay(id, c, dto, portalOrigin()); }

  // Payments and invoices
  @Get('payments/:id') payment(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.billing.paymentForCustomer(id, c); }
  @Get('invoices') invoices(@CurrentCustomer() c: AuthCustomer) { return this.billing.customerInvoices(c); }
  @Get('invoices/:id') invoice(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.billing.customerInvoice(id, c); }

  @Post('invoices/:id/pay')
  @HttpCode(200)
  async payInvoice(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PayDto, @CurrentCustomer() c: AuthCustomer) {
    if (dto.method === 'CARD') return this.billing.startCard(id, c, portalOrigin());
    if (!dto.proofFileId) throw new BadRequestException({ message: 'Upload the transfer proof', fieldErrors: { proofFileId: 'Upload the transfer proof' } });
    await this.billing.submitTransfer(id, c, { proofFileId: dto.proofFileId, reference: dto.reference });
    return { redirectUrl: null };
  }

  // Requests
  @Get('requests') requests(@Query() q: RequestQuery, @CurrentCustomer() c: AuthCustomer) { return this.queries.requests(q, c); }
  @Get('requests/:id') request(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.queries.request(id, c); }

  @Post('requests/:id/cancellation')
  @HttpCode(200)
  async requestCancellation(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelRequestDto, @CurrentCustomer() c: AuthCustomer) {
    const r = await this.queries.request(id, c);
    if (!r.can.cancel) throw new ForbiddenException(r.cancelRequestedAt ? 'You have already asked to cancel this request' : 'This request cannot be cancelled online');
    await this.engine.requestCancellation(id, dto.reason, { kind: 'CUSTOMER', id: c.id, name: `${c.firstName} ${c.lastName}`, email: c.email });
    return this.queries.request(id, c);
  }

  // Companies and their users
  @Get('companies') companies(@CurrentCustomer() c: AuthCustomer) { return this.queries.companies(c); }
  @Get('companies/:id') company(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.queries.company(id, c); }
  @Get('companies/:id/users') users(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) { return this.customers.users(id, c); }
  @Post('companies/:id/users') invite(@Param('id', ParseUUIDPipe) id: string, @Body() dto: InviteDto, @CurrentCustomer() c: AuthCustomer) { return this.customers.invite(id, c, dto); }
  @Delete('companies/:id/users/:userId') @HttpCode(204) removeUser(@Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentCustomer() c: AuthCustomer) { return this.customers.removeUser(id, userId, c); }

  // Files
  @Post('files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async upload(@UploadedFile() file: Express.Multer.File, @CurrentCustomer() c: AuthCustomer) {
    const f = await this.files.uploadForCustomer(file, c);
    return { id: f.id, originalName: f.originalName, mimeType: f.mimeType, size: f.size };
  }

  @Get('files/:id')
  async fileMeta(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer) {
    const f = await this.files.findForCustomer(id, c);
    return { id: f.id, originalName: f.originalName, mimeType: f.mimeType, size: f.size };
  }

  @Get('files/:id/content')
  content(@Param('id', ParseUUIDPipe) id: string, @CurrentCustomer() c: AuthCustomer, @Res() res: Response) {
    return this.files.streamForCustomer(id, c, res);
  }
}

@Controller('public')
export class PublicController {
  constructor(private readonly queries: PortalQueries, private readonly tenants: TenantsService) {}

  @Public()
  @Get('verify/:code')
  verify(@Param('code') code: string) {
    if (!/^[A-Za-z0-9]{6,20}$/.test(code)) throw new NotFoundException('No document has this code');
    return this.queries.verify(code);
  }

  /** Name of the free zone for this host (portal sign-in page). */
  @Public()
  @Get('tenant')
  async tenant() {
    if (!currentContext()?.tenantId) throw new NotFoundException('No free zone is set up for this address');
    const t = await this.tenants.current();
    return { code: t.code, name: t.name, nameAr: t.nameAr };
  }
}

@Module({
  imports: [TenantsModule, FilesModule, BillingModule, WorkflowModule],
  controllers: [PortalAuthController, PortalController, PublicController],
  providers: [PortalQueries, CustomersService, CustomerOidcService, FormationService],
  exports: [FormationService, CustomersService],
})
export class PortalModule {}
