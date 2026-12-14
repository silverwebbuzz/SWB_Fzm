import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { FormationApplication, FormationType, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { aed, BillingService } from '../billing/billing';
import { FeeItem, formationLines, Quote, totals } from '../billing/fees';
import { AuthCustomer } from '../common/decorators';
import { nextCounter } from '../common/counter';
import { requireTenantId } from '../common/request-context';
import { PlatformPrisma, PrismaService, TenantTx } from '../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants';
import { Requester, WorkflowEngine } from '../workflow/engine';
import { WorkflowHooks } from '../workflow/hooks';
import { RulesService } from '../tenants/rules';
import {
  ApplicationData, arabicNameProblem, checkPeople, checkStep, companyNames, countryIdsOf, DATA_STEPS, DataStep, dataKeyOf, FieldErrors, fileIdsOf, Lookups, missingBefore, nameKey, nameProblem,
  parseStep, PEOPLE_STEPS, peopleStepOf, Person, StepKey, STEPS, upgradeData,
} from './steps';

const ACTIVE_COMPANY = { notIn: ['REJECTED', 'CANCELLED'] as ('REJECTED' | 'CANCELLED')[] };
export const FORMATION_JOURNEY = 'COMPANY_FORMATION';
export const FORMATION_SERVICE_CODE = 'company_formation';

const requester = (c: AuthCustomer): Requester => ({ kind: 'CUSTOMER', id: c.id, name: `${c.firstName} ${c.lastName}`, email: c.email });

function addMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Company formation (M06): the customer fills in the 14-step wizard, pays, and the paid application becomes
 * a company (IN_FORMATION) plus a request on the formation service, which staff run from their task queues.
 */
@Injectable()
export class FormationService implements OnModuleInit {
  private readonly log = new Logger(FormationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformPrisma,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
    private readonly engine: WorkflowEngine,
    private readonly hooks: WorkflowHooks,
    private readonly tenants: TenantsService,
    private readonly rules: RulesService,
  ) {}

  onModuleInit() {
    this.billing.onFunds('FORMATION', (e) => this.onFunds(e.invoice.applicationId, e.kind));
    this.hooks.onCancel(async (tx, request) => {
      if (request.source !== 'FORMATION' || !request.companyId) return;
      const res = await tx.company.updateMany({ where: { id: request.companyId, status: 'IN_FORMATION' }, data: { status: 'CANCELLED' } });
      if (res.count) await tx.formationApplication.updateMany({ where: { requestId: request.id }, data: { status: 'CANCELLED' } });
      return res.count ? ['The company being formed was cancelled'] : [];
    });
    this.hooks.register({
      key: 'company.activate', on: ['stage'],
      label: 'Activate the company',
      description: 'Gives the company its licence number, issue and expiry dates and makes it active. Put it on the stage that issues the licence, before its documents are generated.',
      run: async ({ tx, request, actor }) => {
        if (!request.companyId) throw new BadRequestException('This request is not about a company');
        const c = await tx.company.findUnique({ where: { id: request.companyId } });
        if (!c) throw new BadRequestException('The company of this request no longer exists');
        if (c.status === 'ACTIVE') return;
        const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: requireTenantId() } });
        const today = (await this.billing.today()) as string;
        const year = today.slice(0, 4);
        const seq = await nextCounter(tx, `licence:${year}`);
        const licenceNumber = `${tenant.code.toUpperCase()}-${year}-${String(seq).padStart(5, '0')}`;
        const pkg = c.packageId ? await tx.masterItem.findUnique({ where: { id: c.packageId } }) : null;
        const months = Number((pkg?.attributes as { durationMonths?: number } | undefined)?.durationMonths ?? 12) || 12;
        await tx.company.update({
          where: { id: c.id },
          data: { status: 'ACTIVE', licenceNumber, issueDate: new Date(`${today}T00:00:00Z`), expiryDate: new Date(`${addMonths(today, months)}T00:00:00Z`) },
        });
        await tx.requestEvent.create({ data: { tenantId: requireTenantId(), requestId: request.id, type: 'company_activated', summary: `${c.name} registered with licence ${licenceNumber}`, actorId: actor?.id, actorName: actor?.name ?? 'System', public: true } });
      },
    });
    this.hooks.register({
      key: 'company.reject', on: ['stage'],
      label: 'Mark the company rejected',
      description: 'Closes a company that was still being formed. Put it on the rejected end stage of a formation process.',
      run: async ({ tx, request }) => {
        if (!request.companyId) return;
        await tx.company.updateMany({ where: { id: request.companyId, status: 'IN_FORMATION' }, data: { status: 'REJECTED' } });
      },
    });
  }

  // ------------------------------------------------------------ set-up and catalogue

  /** The formation service from Initial processes (or the seeded one), checked ready for customers. */
  async service() {
    const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: requireTenantId() } });
    const mapped = ((tenant.settings as { initialServices?: Record<string, string> }).initialServices ?? {})[FORMATION_JOURNEY];
    const service = mapped
      ? await this.prisma.service.findUnique({ where: { id: mapped } })
      : await this.prisma.service.findFirst({ where: { code: FORMATION_SERVICE_CODE } });
    if (!service || !service.active || !service.processId) return null;
    const published = await this.prisma.processVersion.count({ where: { processId: service.processId, status: 'PUBLISHED' } });
    return published ? service : null;
  }

  private async requireService() {
    const s = await this.service();
    if (!s) throw new BadRequestException('Company formation is not open yet. Please contact us.');
    return s;
  }

  /** Lists for the wizard: packages, company types, add-ons and fees. Activities and countries come from search endpoints. */
  async catalog() {
    const [packages, legalForms, fees, open, rules] = await Promise.all([
      this.prisma.masterItem.findMany({ where: { typeKey: 'package', active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'legal_form', active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.billing.fees(),
      this.service(),
      this.rules.get(),
    ]);
    const billing = await this.tenants.billing();
    return {
      open: !!open,
      vatRate: billing.vatRate,
      rules: rules.formation,
      packages: packages.map((p) => {
        const a = p.attributes as { price?: number; visaQuota?: number; includedActivities?: number; licenceType?: string; durationMonths?: number; description?: string };
        return { id: p.id, code: p.code, name: p.name, nameAr: p.nameAr, price: Number(a.price ?? 0), visaQuota: Number(a.visaQuota ?? 0), includedActivities: Number(a.includedActivities ?? 3), licenceType: a.licenceType ?? null, durationMonths: Number(a.durationMonths ?? 12), description: a.description ?? null };
      }),
      legalForms: legalForms.map((l) => {
        const a = l.attributes as { minShareholders?: number; maxShareholders?: number; corporateShareholders?: boolean; description?: string };
        return { id: l.id, code: l.code, name: l.name, nameAr: l.nameAr, minShareholders: a.minShareholders ?? 1, maxShareholders: a.maxShareholders ?? null, corporateShareholders: a.corporateShareholders !== false, description: a.description ?? null };
      }),
      addons: Object.values(fees).filter((f) => f.category === 'ADDON'),
      fees: Object.values(fees).filter((f) => f.category === 'FORMATION'),
    };
  }

  // ------------------------------------------------------------ lookups and checks

  /** Every name the company answers propose (English and Arabic), for the "already taken" check. */
  private namesOf(data: ApplicationData): string[] {
    const c = data.company;
    if (!c) return [];
    return [...(c.useReservedName ? [c.reservedName] : [...c.names, c.translatedName])].filter((x): x is string => !!x);
  }

  private async lookups(app: FormationApplication, data: ApplicationData, extra: { promoCode?: string } = {}): Promise<Lookups> {
    const today = await this.billing.today();
    const packageId = data.package?.packageId;
    const legalFormId = data.package?.legalFormId;
    const countryIds = countryIdsOf(data);
    const fileIds = fileIdsOf(data);
    const names = this.namesOf(data);
    const [pkg, lf, acts, countries, files, taken, fees, promo, rules] = await Promise.all([
      packageId ? this.prisma.masterItem.findFirst({ where: { id: packageId, typeKey: 'package' } }) : null,
      legalFormId ? this.prisma.masterItem.findFirst({ where: { id: legalFormId, typeKey: 'legal_form' } }) : null,
      this.prisma.masterItem.findMany({ where: { typeKey: 'activity', id: { in: data.activities?.activityIds ?? [] } } }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'country', active: true, id: { in: countryIds } }, select: { id: true } }),
      this.prisma.fileObject.findMany({ where: { id: { in: fileIds }, OR: [{ customerId: app.customerId }, ...(app.requestId ? [{ requestId: app.requestId }] : [])] }, select: { id: true, mimeType: true } }),
      names.length
        ? this.prisma.company.findMany({
          where: { status: ACTIVE_COMPANY, id: app.companyId ? { not: app.companyId } : undefined, OR: names.flatMap((n) => [{ name: { equals: n.trim(), mode: 'insensitive' as const } }, { nameAr: n.trim() }]) },
          select: { name: true, nameAr: true },
        })
        : [],
      this.billing.fees(),
      this.billing.promo(extra.promoCode ?? data.review?.promoCode),
      this.rules.get(),
    ]);
    const pa = (pkg?.attributes ?? {}) as { visaQuota?: number; licenceType?: string };
    const la = (lf?.attributes ?? {}) as { minShareholders?: number; maxShareholders?: number; corporateShareholders?: boolean };
    return {
      today,
      pkg: pkg ? { id: pkg.id, active: pkg.active, visaQuota: Number(pa.visaQuota ?? 0), licenceType: pa.licenceType } : null,
      legalForm: lf ? { id: lf.id, active: lf.active, minShareholders: la.minShareholders, maxShareholders: la.maxShareholders, corporateShareholders: la.corporateShareholders } : null,
      rules: rules.formation,
      activities: acts.map((a) => ({ id: a.id, active: a.active, licenceType: (a.attributes as { licenceType?: string }).licenceType, notOnline: (a.attributes as { notOnline?: boolean }).notOnline === true })),
      countryIds: new Set(countries.map((c) => c.id)),
      files: new Map(files.map((f) => [f.id, { mimeType: f.mimeType }])),
      takenNames: new Set(taken.flatMap((t) => [nameKey(t.name), ...(t.nameAr ? [nameKey(t.nameAr)] : [])])),
      addonCodes: new Set(Object.values(fees).filter((f) => f.category === 'ADDON').map((f) => f.code)),
      promoProblem: promo.problem,
    };
  }

  /** Every step's checks over the whole application. */
  private async fullCheck(app: FormationApplication): Promise<Record<string, FieldErrors>> {
    const data = app.data as ApplicationData;
    const lk = await this.lookups(app, data);
    const out: Record<string, FieldErrors> = {};
    for (const step of DATA_STEPS) {
      const stored = data[dataKeyOf(step)];
      if (stored === undefined) { out[step] = { _: 'Answer this step' }; continue; }
      const { value, errors } = parseStep(step, PEOPLE_STEPS.includes(step) ? { people: stored } : stored);
      const more = value === undefined ? {} : PEOPLE_STEPS.includes(step) ? {} : checkStep(step, value, data, lk);
      if (Object.keys(errors).length || Object.keys(more).length) out[step] = { ...errors, ...more };
    }
    const people = checkPeople(data.people ?? [], lk);
    if (Object.keys(people).length) {
      for (const [k, v] of Object.entries(people)) (out[peopleStepOf(k, data.people ?? [])] ??= {})[k] ??= v;
    }
    return out;
  }

  async quote(app: FormationApplication): Promise<Quote> {
    const data = app.data as ApplicationData;
    const [fees, billing, promo] = await Promise.all([this.billing.fees(), this.tenants.billing(), this.billing.promo(data.review?.promoCode)]);
    const pkg = data.package ? await this.prisma.masterItem.findFirst({ where: { id: data.package.packageId, typeKey: 'package' } }) : null;
    const pa = (pkg?.attributes ?? {}) as { price?: number; includedActivities?: number };
    const lines = formationLines({
      type: app.type,
      pkg: pkg ? { name: pkg.name, price: Number(pa.price ?? 0), includedActivities: Number(pa.includedActivities ?? 3) } : null,
      activityCount: data.activities?.activityIds.length ?? 0,
      establishmentCard: data.package?.establishmentCard ?? false,
      fees: fees as Record<string, FeeItem>,
      addons: (data.package?.addonCodes ?? []).map((c) => fees[c]).filter((f): f is NonNullable<typeof f> => !!f && f.category === 'ADDON'),
    });
    return totals(lines, billing.vatRate, promo.promo, promo.problem);
  }

  // ------------------------------------------------------------ applications

  private async own(id: string, customer: AuthCustomer) {
    const app = await this.prisma.formationApplication.findUnique({ where: { id } });
    if (!app || app.customerId !== customer.id) throw new NotFoundException('Application not found');
    return this.upgrade(app);
  }

  /** Moves the answers of an application saved by the earlier wizard into the current steps. */
  private async upgrade(app: FormationApplication): Promise<FormationApplication> {
    const up = upgradeData((app.data ?? {}) as Record<string, unknown>, app.type, app.completed);
    if (!up) return app;
    return this.prisma.formationApplication.update({ where: { id: app.id }, data: { data: up.data as unknown as Prisma.InputJsonValue, completed: up.completed } });
  }

  /** The application as the wizard sees it, with the live quote and what can be done next. */
  async view(app: FormationApplication) {
    const [quote, invoice, request] = await Promise.all([
      this.quote(app),
      app.invoiceId ? this.prisma.invoice.findUnique({ where: { id: app.invoiceId }, include: { payments: { orderBy: { createdAt: 'desc' } } } }) : null,
      app.requestId ? this.prisma.request.findUnique({ where: { id: app.requestId }, select: { id: true, number: true, status: true } }) : null,
    ]);
    const amending = app.status === 'SUBMITTED' && request?.status === 'NEED_MORE_INFO' && invoice?.status !== 'UNPAID';
    return {
      id: app.id, type: app.type, status: app.status, completed: app.completed, data: app.data as ApplicationData,
      createdAt: app.createdAt, updatedAt: app.updatedAt, submittedAt: app.submittedAt, companyId: app.companyId,
      steps: STEPS, quote, invoice, request,
      can: { edit: app.status === 'DRAFT' || amending, amend: amending, checkout: app.status === 'DRAFT', pay: !!invoice && invoice.status === 'UNPAID' && (app.status === 'AWAITING_PAYMENT' || app.status === 'SUBMITTED'), cancel: app.status === 'DRAFT' || (app.status === 'AWAITING_PAYMENT' && invoice?.status === 'UNPAID') },
    };
  }

  async create(customer: AuthCustomer, type: FormationType) {
    await this.requireService();
    const open = await this.prisma.formationApplication.count({ where: { customerId: customer.id, status: { in: ['DRAFT', 'AWAITING_PAYMENT'] } } });
    if (open >= 5) throw new BadRequestException('You already have 5 applications in progress. Continue or cancel one first.');
    const app = await this.prisma.formationApplication.create({ data: { tenantId: requireTenantId(), customerId: customer.id, type } });
    await this.audit.record({ action: 'formation.started', entityType: 'FormationApplication', entityId: app.id, summary: `${customer.email} started a ${type.toLowerCase()} company application` });
    return this.view(app);
  }

  async list(customer: AuthCustomer) {
    const apps = await this.prisma.formationApplication.findMany({ where: { customerId: customer.id, status: { not: 'CANCELLED' } }, orderBy: { updatedAt: 'desc' }, take: 50 });
    return apps.map((a) => ({ id: a.id, type: a.type, status: a.status, completed: a.completed, name: (a.data as ApplicationData).company ? companyNames((a.data as ApplicationData).company!).name || null : null, companyId: a.companyId, requestId: a.requestId, updatedAt: a.updatedAt }));
  }

  async get(id: string, customer: AuthCustomer) {
    let app = await this.own(id, customer);
    // Recover if the payment arrived but releasing the application failed (e.g. a restart mid-way).
    if (app.status === 'AWAITING_PAYMENT' && app.invoiceId) {
      const inv = await this.prisma.invoice.findUnique({ where: { id: app.invoiceId } });
      if (inv && ['PAID', 'PENDING_REVIEW'].includes(inv.status)) {
        await this.submit(app.id).catch((e) => this.log.error(`Submitting application ${app.id} failed: ${(e as Error).message}`));
        app = await this.own(id, customer);
      }
    }
    return this.view(app);
  }

  async saveStep(id: string, step: StepKey, input: unknown, customer: AuthCustomer) {
    if (step === 'payment') throw new BadRequestException('Pay from the payment step');
    const app = await this.own(id, customer);
    const v = await this.view(app);
    if (!v.can.edit) throw new ConflictException(app.status === 'AWAITING_PAYMENT' ? 'Go back to editing before changing answers' : 'This application can no longer be changed');
    const missing = missingBefore(step, app.completed);
    if (missing.length) throw new BadRequestException({ message: `Answer the earlier steps first: ${missing.join(', ')}`, missingSteps: missing });
    const parsed = parseStep(step, input);
    if (parsed.value === undefined) throw new BadRequestException({ message: 'Some answers need attention', fieldErrors: parsed.errors });
    const data = { ...(app.data as ApplicationData) };
    const val = parsed.value as Record<string, unknown> | Person[];
    const next = { ...data, [dataKeyOf(step)]: val } as ApplicationData;
    const lk = await this.lookups(app, next, { promoCode: step === 'review' ? (val as { promoCode?: string }).promoCode ?? '' : undefined });
    const errors = checkStep(step, val, next, lk);
    if (Object.keys(errors).length) throw new BadRequestException({ message: 'Some answers need attention', fieldErrors: errors });
    let completed = [...new Set([...app.completed, step])];
    let type = app.type;
    if (step === 'package') {
      const pkgVal = val as NonNullable<ApplicationData['package']>;
      type = pkgVal.formationType as FormationType;
      // Another package can need other activities; another company type other shareholders: check those steps again.
      if (data.package && data.package.packageId !== pkgVal.packageId) completed = completed.filter((s) => s !== 'activities');
      if (data.package && data.package.legalFormId !== pkgVal.legalFormId) completed = completed.filter((s) => s !== 'shareholders');
    }
    const saved = await this.prisma.formationApplication.update({ where: { id: app.id }, data: { data: next as unknown as Prisma.InputJsonValue, completed, type } });
    return this.view(saved);
  }

  /** Final check, then an invoice: the application waits for payment. */
  async checkout(id: string, customer: AuthCustomer) {
    const app = await this.own(id, customer);
    if (app.status !== 'DRAFT') throw new ConflictException('This application was already checked out');
    await this.requireService();
    const problems = await this.fullCheck(app);
    if (Object.keys(problems).length) throw new BadRequestException({ message: 'Some steps need attention before payment', stepErrors: problems });
    const quote = await this.quote(app);
    if (quote.promoError) throw new BadRequestException({ message: quote.promoError, stepErrors: { review: { promoCode: quote.promoError } } });
    const saved = await this.prisma.$transaction(async (tx) => {
      if (app.invoiceId) await tx.invoice.updateMany({ where: { id: app.invoiceId, status: 'UNPAID' }, data: { status: 'CANCELLED' } });
      const inv = await this.billing.createInvoice(tx, { purpose: 'FORMATION', customerId: customer.id, applicationId: app.id, quote });
      return tx.formationApplication.update({ where: { id: app.id }, data: { status: 'AWAITING_PAYMENT', invoiceId: inv.id } });
    });
    await this.billing.queuePdf('invoice_pdf', saved.invoiceId!);
    await this.audit.record({ action: 'formation.checked_out', entityType: 'FormationApplication', entityId: app.id, summary: `Application checked out for ${quote.total / 100} AED` });
    return this.view(saved);
  }

  /** Back from the payment step to change answers; the unpaid invoice is cancelled. */
  async reopen(id: string, customer: AuthCustomer) {
    const app = await this.own(id, customer);
    if (app.status !== 'AWAITING_PAYMENT') throw new ConflictException('This application is not waiting for payment');
    const inv = app.invoiceId ? await this.prisma.invoice.findUnique({ where: { id: app.invoiceId } }) : null;
    if (inv && inv.status !== 'UNPAID') throw new ConflictException('A payment is already on its way for this application');
    const saved = await this.prisma.$transaction(async (tx) => {
      if (inv) await tx.invoice.update({ where: { id: inv.id }, data: { status: 'CANCELLED' } });
      return tx.formationApplication.update({ where: { id: app.id }, data: { status: 'DRAFT', invoiceId: null } });
    });
    return this.view(saved);
  }

  async cancel(id: string, customer: AuthCustomer) {
    const app = await this.own(id, customer);
    const v = await this.view(app);
    if (!v.can.cancel) throw new ConflictException('This application can no longer be cancelled here');
    await this.prisma.$transaction(async (tx) => {
      if (app.invoiceId) await tx.invoice.updateMany({ where: { id: app.invoiceId, status: 'UNPAID' }, data: { status: 'CANCELLED' } });
      await tx.formationApplication.update({ where: { id: app.id }, data: { status: 'CANCELLED' } });
    });
    await this.audit.record({ action: 'formation.cancelled', entityType: 'FormationApplication', entityId: app.id, summary: 'Application cancelled by the customer' });
  }

  /** Pays the application's invoice by card (returns the gateway URL) or by bank transfer (proof upload). */
  async pay(id: string, customer: AuthCustomer, input: { method: 'CARD' | 'BANK_TRANSFER'; proofFileId?: string; reference?: string }, origin: string) {
    const app = await this.own(id, customer);
    if (!app.invoiceId) throw new BadRequestException('Check out the application first');
    if (input.method === 'CARD') return this.billing.startCard(app.invoiceId, customer, origin);
    if (!input.proofFileId) throw new BadRequestException({ message: 'Upload the transfer proof', fieldErrors: { proofFileId: 'Upload the transfer proof' } });
    await this.billing.submitTransfer(app.invoiceId, customer, { proofFileId: input.proofFileId, reference: input.reference });
    return { redirectUrl: null, application: await this.get(app.id, customer) };
  }

  /** Money is on its way: release the application, or resume a request waiting for payment. */
  private async onFunds(applicationId: string | null, kind: 'paid' | 'proof') {
    if (!applicationId) return;
    const app = await this.prisma.formationApplication.findUnique({ where: { id: applicationId } });
    if (!app) return;
    if (app.status === 'AWAITING_PAYMENT') return void (await this.submit(app.id));
    if (app.status !== 'SUBMITTED' || !app.requestId) return;
    const req = await this.prisma.request.findUnique({ where: { id: app.requestId } });
    if (!req) return;
    if (req.status === 'NEED_MORE_INFO') {
      const customer = await this.prisma.customerUser.findUniqueOrThrow({ where: { id: app.customerId } });
      await this.engine.resubmit(req.id, null, { kind: 'CUSTOMER', id: customer.id, name: `${customer.firstName} ${customer.lastName}` }, { summary: kind === 'paid' ? 'Applicant paid by card' : 'Applicant sent a new transfer proof' });
    } else if (kind === 'paid') await this.engine.runAutoActions(req.id);
  }

  /** Creates the company (IN_FORMATION) with its people and activities, and the request on the formation service. */
  async submit(applicationId: string) {
    const app = await this.prisma.formationApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.status !== 'AWAITING_PAYMENT') return;
    const service = await this.requireService();
    const customer = await this.prisma.customerUser.findUniqueOrThrow({ where: { id: app.customerId } });
    const data = app.data as ApplicationData;
    const by: Requester = { kind: 'CUSTOMER', id: customer.id, name: `${customer.firstName} ${customer.lastName}`, email: customer.email };
    let companyId = '';
    const req = await this.engine.submitPrepared(
      { serviceId: service.id, source: 'FORMATION', data: this.snapshot(app), applicantName: by.name, applicantEmail: customer.email, customerId: customer.id },
      by,
      {
        before: async (tx) => {
          // Claim the application first so a second payment notification cannot submit it twice.
          const claimed = await tx.formationApplication.updateMany({ where: { id: app.id, status: 'AWAITING_PAYMENT' }, data: { status: 'SUBMITTED', submittedAt: new Date() } });
          if (!claimed.count) throw new ConflictException('This application was already submitted');
          const names = companyNames(data.company!);
          const company = await tx.company.create({ data: { tenantId: requireTenantId(), name: names.name, proposedNames: names.proposed, formationType: app.type, status: 'IN_FORMATION', ...(await this.companyFields(tx, data)) } });
          companyId = company.id;
          await this.writePeopleAndActivities(tx, company.id, data);
          await tx.companyUser.create({ data: { tenantId: requireTenantId(), companyId: company.id, customerId: customer.id, role: 'OWNER' } });
          return { companyId: company.id };
        },
        after: async (tx, request) => {
          await tx.formationApplication.update({ where: { id: app.id }, data: { companyId, requestId: request.id } });
          if (app.invoiceId) {
            const inv = await tx.invoice.update({ where: { id: app.invoiceId }, data: { requestId: request.id, companyId }, include: { payments: { where: { status: 'SUCCEEDED' }, take: 1 } } });
            // The card payment arrived before the request existed: put it in the request's history too.
            if (inv.status === 'PAID') {
              await tx.requestEvent.create({ data: { tenantId: requireTenantId(), requestId: request.id, type: 'payment_confirmed', summary: `Payment of ${aed(inv.total)} received${inv.payments[0]?.method === 'CARD' ? ' by card' : ''}`, actorName: 'System', public: true } });
            }
            const proofs = await tx.payment.findMany({ where: { invoiceId: app.invoiceId, proofFileId: { not: null } }, select: { proofFileId: true } });
            await tx.fileObject.updateMany({ where: { id: { in: proofs.map((p) => p.proofFileId!) }, requestId: null }, data: { requestId: request.id } });
          }
          await tx.fileObject.updateMany({ where: { id: { in: fileIdsOf(data) }, customerId: customer.id, requestId: null }, data: { requestId: request.id } });
        },
      },
    );
    await this.audit.record({ action: 'formation.submitted', entityType: 'FormationApplication', entityId: app.id, summary: `Application submitted as ${req.number}` });
    return req;
  }

  /** The customer answers a "need more information" return by changing the application and sending it again. */
  async resubmit(id: string, customer: AuthCustomer) {
    const app = await this.own(id, customer);
    const v = await this.view(app);
    if (!v.can.amend || !app.requestId || !app.companyId) throw new ConflictException('This application is not waiting for changes');
    const problems = await this.fullCheck(app);
    delete problems.review;
    if (Object.keys(problems).length) throw new BadRequestException({ message: 'Some steps need attention', stepErrors: problems });
    const data = app.data as ApplicationData;
    let flush: () => Promise<void> = async () => undefined;
    await this.prisma.$transaction(async (tx) => {
      const names = companyNames(data.company!);
      await tx.company.update({ where: { id: app.companyId! }, data: { name: names.name, proposedNames: names.proposed, ...(await this.companyFields(tx, data)) } });
      await tx.companyPerson.deleteMany({ where: { companyId: app.companyId! } });
      await tx.companyActivity.deleteMany({ where: { companyId: app.companyId! } });
      await this.writePeopleAndActivities(tx, app.companyId!, data);
      await tx.fileObject.updateMany({ where: { id: { in: fileIdsOf(data) }, customerId: customer.id, requestId: null }, data: { requestId: app.requestId } });
      flush = await this.engine.resubmit(app.requestId!, this.snapshot(app), requester(customer), { tx });
    }, { timeout: 20_000 });
    await flush();
    return this.get(id, customer);
  }

  private snapshot(app: FormationApplication): Record<string, unknown> {
    return { applicationId: app.id, type: app.type, ...(app.data as object) };
  }

  private async companyFields(tx: TenantTx, data: ApplicationData) {
    const p = data.package!, c = data.company!, a = data.activities!;
    const pkg = await tx.masterItem.findFirst({ where: { id: p.packageId, typeKey: 'package' } });
    const pa = (pkg?.attributes ?? {}) as { visaQuota?: number; licenceType?: string };
    return {
      nameAr: companyNames(c).nameAr, legalFormId: p.legalFormId, packageId: p.packageId, licenceType: pa.licenceType ?? null,
      shareCapital: c.shareCapital, shareCount: c.shareCount, visaQuota: Number(pa.visaQuota ?? 0), visasRequested: p.visasRequested,
      establishmentCard: p.establishmentCard, officeType: c.officeType, email: c.email, phone: c.phone, address: c.address || null,
      details: {
        business: { description: a.description, turnover: a.turnover, sourceOfFunds: a.sourceOfFunds, countryIds: a.countryIds, website: a.website },
        addons: p.addonCodes, primaryActivityId: a.primaryActivityId, activityMethod: a.method,
        naming: c.useReservedName
          ? { reserved: true, reservedName: c.reservedName, reservationFileId: c.reservationFileId }
          : { reserved: false, language: c.language, names: c.names, translation: c.translation, translatedName: c.translatedName },
        remarks: data.remarks?.hasRemarks ? data.remarks.text ?? null : null,
      } as Prisma.InputJsonValue,
    };
  }

  private async writePeopleAndActivities(tx: TenantTx, companyId: string, data: ApplicationData) {
    const tenantId = requireTenantId();
    const d = (s?: string) => (s ? new Date(`${s}T00:00:00Z`) : null);
    await tx.companyPerson.createMany({
      data: (data.people ?? []).map((p, i) => ({
        tenantId, companyId, roles: p.roles, kind: p.kind, firstName: p.firstName ?? null, lastName: p.lastName ?? null, corporateName: p.corporateName ?? null,
        countryId: p.countryId ?? null, dateOfBirth: d(p.dateOfBirth), passportNumber: p.passportNumber ?? null, passportExpiry: d(p.passportExpiry), registrationNumber: p.registrationNumber ?? null,
        email: p.email ?? null, phone: p.phone ?? null, sharePercent: p.roles.includes('SHAREHOLDER') ? p.sharePercent ?? null : null, sortOrder: i,
        details: {
          key: p.key, throughKey: p.throughKey, passportFileId: p.passportFileId, passportSpecialFileId: p.passportSpecialFileId, photoFileId: p.photoFileId, coiFileId: p.coiFileId,
          fullNameAr: p.fullNameAr, placeOfBirthId: p.placeOfBirthId, passportCountryId: p.passportCountryId, passportIssuePlace: p.passportIssuePlace, passportIssueDate: p.passportIssueDate,
          address: p.address, addressCountryId: p.addressCountryId, city: p.city, visitedUae: p.visitedUae, hasResidenceVisa: p.hasResidenceVisa, insideUae: p.insideUae,
        },
      })),
    });
    await tx.companyActivity.createMany({ data: (data.activities?.activityIds ?? []).map((a) => ({ tenantId, companyId, activityId: a, isPrimary: a === data.activities!.primaryActivityId })) });
  }

  /** Name availability check while typing (not a reservation). */
  async checkName(name: string, language: 'EN' | 'AR' = 'EN') {
    const n = name.trim();
    const taken = await this.prisma.company.findFirst({ where: { status: ACTIVE_COMPANY, OR: [{ name: { equals: n, mode: 'insensitive' } }, { nameAr: n }] }, select: { id: true } });
    const set = taken ? new Set([nameKey(n)]) : undefined;
    const problem = language === 'AR' ? arabicNameProblem(n, set) : nameProblem(n, set);
    return { name: n, available: !problem, problem };
  }

  /**
   * People already on the customer's own companies, for "Existing user? Yes": their details fill in the form
   * so the customer does not type them again. Only companies the customer belongs to are searched. Documents
   * are not carried over: the customer uploads current copies.
   */
  async knownPeople(customer: AuthCustomer) {
    const ms = await this.prisma.companyUser.findMany({ where: { customerId: customer.id }, select: { companyId: true } });
    const rows = await this.prisma.companyPerson.findMany({ where: { companyId: { in: ms.map((m) => m.companyId) } }, orderBy: { id: 'desc' }, take: 200 });
    const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : undefined);
    const seen = new Set<string>();
    const out: Omit<Person, 'key' | 'roles' | 'sharePercent' | 'throughKey'>[] = [];
    for (const r of rows) {
      const id = (r.kind === 'CORPORATE' ? `c:${r.registrationNumber ?? r.corporateName}` : `i:${r.passportNumber ?? r.email}`).toLowerCase();
      if (seen.has(id)) continue;
      seen.add(id);
      const d = (r.details ?? {}) as Partial<Person>;
      out.push({
        kind: r.kind as Person['kind'], firstName: r.firstName ?? undefined, lastName: r.lastName ?? undefined, corporateName: r.corporateName ?? undefined, countryId: r.countryId ?? undefined,
        dateOfBirth: ymd(r.dateOfBirth), passportNumber: r.passportNumber ?? undefined, passportExpiry: ymd(r.passportExpiry), registrationNumber: r.registrationNumber ?? undefined,
        email: r.email ?? undefined, phone: r.phone ?? undefined, fullNameAr: d.fullNameAr, placeOfBirthId: d.placeOfBirthId, passportCountryId: d.passportCountryId,
        passportIssuePlace: d.passportIssuePlace, passportIssueDate: d.passportIssueDate, address: d.address, addressCountryId: d.addressCountryId, city: d.city,
        visitedUae: d.visitedUae, hasResidenceVisa: d.hasResidenceVisa, insideUae: d.insideUae,
      });
    }
    return out;
  }
}
