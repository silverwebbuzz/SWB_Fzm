import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { BullModule } from '@nestjs/bullmq';
import {
  BadRequestException, ConflictException, Controller, ForbiddenException, Get, Injectable, Logger, Module, NotFoundException, OnModuleInit,
  Param, ParseUUIDPipe, Query, Res,
} from '@nestjs/common';
import { Invoice, InvoiceStatus, Payment, Prisma } from '@prisma/client';
import { Job, Queue } from 'bullmq';
import { IsEnum, IsOptional } from 'class-validator';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { AuthCustomer, Public, RequirePermissions } from '../common/decorators';
import { nextCounter } from '../common/counter';
import { pageArgs, PageQuery } from '../common/pagination';
import { currentContext, requireTenantId, runForTenant } from '../common/request-context';
import { config } from '../config/config';
import { FilesModule, FilesService } from '../files/files';
import { PlatformPrisma, PrismaService, TenantTx } from '../prisma/prisma.service';
import { localDate } from '../tenants/calendar';
import { TenantsModule, TenantsService } from '../tenants/tenants';
import { escapeHtmlText as esc } from '../templates/render';
import { TemplatesModule, TemplatesService } from '../templates/templates';
import { WorkflowHooks } from '../workflow/hooks';
import { WorkflowModule } from '../workflow/requests';
import { FeeItem, Promo, promoProblem, Quote, QuoteLine, toAed } from './fees';
import { gatewayFor, sign, verifySignature } from './gateway';

export const BILLING_QUEUE = 'billing';
type BillingJob = { kind: 'invoice_pdf' | 'receipt_pdf'; tenantId: string; invoiceId: string };

/** Called when money is on its way for an invoice: a card payment succeeded ("paid") or a transfer proof arrived ("proof"). */
export type FundsHandler = (e: { invoice: Invoice; payment: Payment; kind: 'paid' | 'proof' }) => Promise<void>;

export const aed = (fils: number) => `AED ${toAed(fils).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Invoices and payments (M09 basic). Amounts are in fils. Paying an invoice releases the work it is for:
 * modules register a handler per invoice purpose (FORMATION ...).
 */
@Injectable()
export class BillingService implements OnModuleInit {
  private readonly log = new Logger(BillingService.name);
  private readonly handlers = new Map<string, FundsHandler>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tenants: TenantsService,
    private readonly hooks: WorkflowHooks,
    @InjectQueue(BILLING_QUEUE) private readonly queue: Queue<BillingJob>,
  ) {}

  onModuleInit() {
    this.hooks.onCancel((tx, request) => this.onRequestCancelled(tx, request.id));
    this.hooks.register({
      key: 'payment.confirm', on: ['action'],
      label: 'Confirm the payment',
      description: 'Marks the request’s bank transfer as received and the invoice as paid. If the invoice is already paid (by card), the task completes by itself.',
      ready: async (tx, req) => (await tx.invoice.count({ where: { requestId: req.id, status: 'PAID' } })) > 0,
      run: async ({ tx, request, actor, defer }) => {
        const invoice = await tx.invoice.findFirst({ where: { requestId: request.id, status: { not: 'CANCELLED' } }, orderBy: { issuedAt: 'desc' } });
        if (!invoice) throw new BadRequestException('This request has no invoice');
        if (invoice.status === 'PAID') return;
        const pending = await tx.payment.findFirst({ where: { invoiceId: invoice.id, method: 'BANK_TRANSFER', status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
        if (!pending) throw new BadRequestException('No payment has arrived yet. Ask the applicant to pay or upload the transfer proof.');
        await tx.payment.update({ where: { id: pending.id }, data: { status: 'SUCCEEDED', reviewedById: actor?.id, reviewedAt: new Date() } });
        await tx.invoice.update({ where: { id: invoice.id }, data: { status: 'PAID', paidAt: new Date() } });
        await tx.requestEvent.create({ data: { tenantId: requireTenantId(), requestId: request.id, type: 'payment_confirmed', summary: `Payment of ${aed(invoice.total)} received (bank transfer)`, actorId: actor?.id, actorName: actor?.name ?? 'System', public: true } });
        defer(() => this.queuePdf('receipt_pdf', invoice.id));
      },
    });
    this.hooks.register({
      key: 'payment.reject', on: ['action'],
      label: 'Reject the transfer proof',
      description: 'Marks the waiting bank transfer as not received and the invoice as unpaid again, so the applicant can pay again. Use on a "return to applicant" action.',
      run: async ({ tx, request, actor, comment }) => {
        const invoice = await tx.invoice.findFirst({ where: { requestId: request.id, status: 'PENDING_REVIEW' } });
        if (!invoice) return;
        await tx.payment.updateMany({ where: { invoiceId: invoice.id, status: 'PENDING', method: 'BANK_TRANSFER' }, data: { status: 'REJECTED', reviewedById: actor?.id, reviewedAt: new Date(), reviewNote: comment ?? null } });
        await tx.invoice.update({ where: { id: invoice.id }, data: { status: 'UNPAID' } });
      },
    });
  }

  /** When a request is cancelled: unpaid invoices are cancelled; a paid one is noted for a refund (refunds arrive with full billing). */
  private async onRequestCancelled(tx: TenantTx, requestId: string): Promise<string[]> {
    const notes: string[] = [];
    for (const inv of await tx.invoice.findMany({ where: { requestId, status: { not: 'CANCELLED' } } })) {
      if (inv.status === 'PAID') {
        notes.push(`${inv.number} was paid (${aed(inv.total)}): arrange the refund`);
        continue;
      }
      await tx.payment.updateMany({ where: { invoiceId: inv.id, status: 'PENDING' }, data: { status: 'REJECTED', reviewedAt: new Date(), reviewNote: 'Request cancelled' } });
      await tx.invoice.update({ where: { id: inv.id }, data: { status: 'CANCELLED' } });
      notes.push(`${inv.number} cancelled (${aed(inv.total)} unpaid)`);
    }
    return notes;
  }

  onFunds(purpose: string, handler: FundsHandler) {
    this.handlers.set(purpose, handler);
  }

  private async emit(invoice: Invoice, payment: Payment, kind: 'paid' | 'proof') {
    const h = this.handlers.get(invoice.purpose);
    if (!h) return;
    await h({ invoice, payment, kind }).catch((e) => this.log.error(`Releasing ${invoice.number} failed: ${(e as Error).message}`));
  }

  // ------------------------------------------------------------ pricing inputs

  /** Active fee items by code. */
  async fees(): Promise<Record<string, FeeItem & { category: string; description?: string }>> {
    const rows = await this.prisma.masterItem.findMany({ where: { typeKey: 'fee', active: true }, orderBy: { sortOrder: 'asc' } });
    return Object.fromEntries(rows.map((r) => {
      const a = r.attributes as { amount?: number; vatable?: boolean; category?: string; description?: string };
      return [r.code, { code: r.code, name: r.name, nameAr: r.nameAr, amount: Number(a.amount ?? 0), vatable: a.vatable !== false, category: a.category ?? 'FORMATION', description: a.description }];
    }));
  }

  async today() {
    return localDate(new Date(), (await this.tenants.calendar()).timezone);
  }

  /** A promo code ready to apply, or why it cannot be used. Uses count paid and under-review invoices. */
  async promo(code: string | undefined): Promise<{ promo: Promo | null; problem: string | null }> {
    if (!code) return { promo: null, problem: null };
    const item = await this.prisma.masterItem.findFirst({ where: { typeKey: 'promo_code', code: { equals: code, mode: 'insensitive' } } });
    const used = item ? await this.prisma.invoice.count({ where: { promoCode: item.code, status: { in: ['PAID', 'PENDING_REVIEW'] } } }) : 0;
    const problem = promoProblem(item ? { active: item.active, attributes: item.attributes as Record<string, never> } : null, await this.today(), used);
    if (problem || !item) return { promo: null, problem };
    const a = item.attributes as { discountType?: 'PERCENT' | 'AMOUNT'; value?: number };
    return { promo: { code: item.code, discountType: a.discountType ?? 'PERCENT', value: Number(a.value ?? 0) }, problem: null };
  }

  // ------------------------------------------------------------ invoices

  async createInvoice(tx: TenantTx, input: { purpose: string; customerId: string; applicationId?: string; companyId?: string; quote: Quote }) {
    const year = new Date().getUTCFullYear();
    const number = `INV-${year}-${String(await nextCounter(tx, `invoice:${year}`)).padStart(6, '0')}`;
    const q = input.quote;
    return tx.invoice.create({
      data: {
        tenantId: requireTenantId(), number, purpose: input.purpose, customerId: input.customerId, applicationId: input.applicationId, companyId: input.companyId,
        lines: q.lines as unknown as Prisma.InputJsonValue, subtotal: q.subtotal, discount: q.discount, vatRate: q.vatRate, vatAmount: q.vatAmount, total: q.total, promoCode: q.promoCode,
      },
    });
  }

  async queuePdf(kind: BillingJob['kind'], invoiceId: string) {
    await this.queue.add(kind, { kind, tenantId: requireTenantId(), invoiceId }, { attempts: 4, backoff: { type: 'exponential', delay: 10_000 }, removeOnComplete: 500, removeOnFail: 1000 });
  }

  private async ownInvoice(invoiceId: string, customer: AuthCustomer) {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!inv || inv.customerId !== customer.id) throw new NotFoundException('Invoice not found');
    return inv;
  }

  /** Starts a card payment and returns the gateway page to send the browser to. */
  async startCard(invoiceId: string, customer: AuthCustomer, origin: string) {
    const gateway = gatewayFor();
    if (!gateway) throw new BadRequestException('Card payments are not available yet. Please pay by bank transfer.');
    const inv = await this.ownInvoice(invoiceId, customer);
    if (inv.status === 'PAID') throw new ConflictException('This invoice is already paid');
    if (inv.status === 'PENDING_REVIEW') throw new ConflictException('Your transfer proof is being checked');
    if (inv.status === 'CANCELLED') throw new ConflictException('This invoice was cancelled');
    const p = await this.prisma.payment.create({ data: { tenantId: requireTenantId(), invoiceId: inv.id, method: 'CARD', amount: inv.total, gateway: gateway.name } });
    await this.prisma.payment.update({ where: { id: p.id }, data: { gatewayRef: p.id } });
    await this.audit.record({ action: 'payment.started', entityType: 'Invoice', entityId: inv.id, summary: `Card payment started for ${inv.number} (${aed(inv.total)})` });
    return { paymentId: p.id, redirectUrl: gateway.checkoutUrl(p.id, origin) };
  }

  /** A bank transfer: the customer uploads the proof; Finance confirms it on the payment review task. */
  async submitTransfer(invoiceId: string, customer: AuthCustomer, input: { proofFileId: string; reference?: string }) {
    const inv = await this.ownInvoice(invoiceId, customer);
    if (inv.status !== 'UNPAID') throw new ConflictException(inv.status === 'PAID' ? 'This invoice is already paid' : 'A transfer proof is already being checked');
    const file = await this.prisma.fileObject.findUnique({ where: { id: input.proofFileId } });
    if (!file || file.customerId !== customer.id) throw new BadRequestException('Upload the transfer proof again');
    const { payment, invoice } = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: { tenantId: requireTenantId(), invoiceId: inv.id, method: 'BANK_TRANSFER', amount: inv.total, proofFileId: file.id, reference: input.reference || null },
      });
      const invoice = await tx.invoice.update({ where: { id: inv.id }, data: { status: 'PENDING_REVIEW' } });
      if (inv.requestId) await tx.fileObject.update({ where: { id: file.id }, data: { requestId: inv.requestId } });
      return { payment, invoice };
    });
    await this.audit.record({ action: 'payment.transfer_submitted', entityType: 'Invoice', entityId: inv.id, summary: `Transfer proof sent for ${inv.number} (${aed(inv.total)})` });
    await this.emit(invoice, payment, 'proof');
    return payment;
  }

  /** The gateway's answer for a card payment. Idempotent: only a pending payment changes. */
  async settleCard(paymentId: string, success: boolean) {
    const result = await this.prisma.$transaction(async (tx) => {
      const p = await tx.payment.findUnique({ where: { id: paymentId }, include: { invoice: true } });
      if (!p || p.method !== 'CARD') throw new NotFoundException('Payment not found');
      if (p.status !== 'PENDING') return { payment: p, invoice: p.invoice, changed: false };
      if (!success) {
        const payment = await tx.payment.update({ where: { id: p.id }, data: { status: 'FAILED' } });
        return { payment, invoice: p.invoice, changed: true };
      }
      if (p.invoice.status === 'PAID') {
        // Paid twice (two tabs): keep the money visible for a refund instead of hiding it.
        const payment = await tx.payment.update({ where: { id: p.id }, data: { status: 'SUCCEEDED', reviewNote: 'Invoice was already paid: refund due' } });
        return { payment, invoice: p.invoice, changed: false };
      }
      const payment = await tx.payment.update({ where: { id: p.id }, data: { status: 'SUCCEEDED' } });
      const invoice = await tx.invoice.update({ where: { id: p.invoiceId }, data: { status: 'PAID', paidAt: new Date() } });
      if (invoice.requestId) {
        await tx.requestEvent.create({ data: { tenantId: requireTenantId(), requestId: invoice.requestId, type: 'payment_confirmed', summary: `Payment of ${aed(invoice.total)} received by card`, actorName: 'System', public: true } });
      }
      return { payment, invoice, changed: true };
    });
    await this.audit.record({ action: success ? 'payment.succeeded' : 'payment.failed', entityType: 'Invoice', entityId: result.invoice.id, summary: `Card payment ${success ? 'succeeded' : 'failed'} for ${result.invoice.number}` });
    if (result.changed && success) {
      await this.queuePdf('receipt_pdf', result.invoice.id);
      await this.emit(result.invoice, result.payment, 'paid');
    }
    return result;
  }

  async paymentForCustomer(paymentId: string, customer: AuthCustomer) {
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { invoice: true } });
    if (!p || p.invoice.customerId !== customer.id) throw new NotFoundException('Payment not found');
    return { id: p.id, status: p.status, method: p.method, amount: p.amount, invoice: { id: p.invoice.id, number: p.invoice.number, status: p.invoice.status, applicationId: p.invoice.applicationId, requestId: p.invoice.requestId } };
  }

  async customerInvoices(customer: AuthCustomer) {
    return this.prisma.invoice.findMany({
      where: { customerId: customer.id }, orderBy: { issuedAt: 'desc' }, take: 100,
      select: { id: true, number: true, purpose: true, status: true, total: true, currency: true, issuedAt: true, paidAt: true, invoiceFileId: true, receiptFileId: true, applicationId: true, requestId: true },
    });
  }

  async customerInvoice(invoiceId: string, customer: AuthCustomer) {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, include: { payments: { orderBy: { createdAt: 'desc' } } } });
    if (!inv || inv.customerId !== customer.id) throw new NotFoundException('Invoice not found');
    return inv;
  }

  // ------------------------------------------------------------ staff

  async list(q: InvoiceQuery) {
    const where: Prisma.InvoiceWhereInput = {
      status: q.status,
      OR: q.search ? [{ number: { contains: q.search, mode: 'insensitive' } }, { promoCode: { contains: q.search, mode: 'insensitive' } }] : undefined,
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({ where, orderBy: { issuedAt: 'desc' }, ...pageArgs(q), include: { payments: { orderBy: { createdAt: 'desc' } } } }),
      this.prisma.invoice.count({ where }),
    ]);
    const customers = await this.prisma.customerUser.findMany({ where: { id: { in: items.map((i) => i.customerId).filter((x): x is string => !!x) } }, select: { id: true, firstName: true, lastName: true, email: true } });
    const requests = await this.prisma.request.findMany({ where: { id: { in: items.map((i) => i.requestId).filter((x): x is string => !!x) } }, select: { id: true, number: true } });
    return {
      items: items.map((i) => ({ ...i, customer: customers.find((c) => c.id === i.customerId) ?? null, request: requests.find((r) => r.id === i.requestId) ?? null })),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  /** The invoice and payments of a request, for the back-office request page. */
  async forRequest(requestId: string) {
    const invoices = await this.prisma.invoice.findMany({ where: { requestId }, orderBy: { issuedAt: 'desc' }, include: { payments: { orderBy: { createdAt: 'desc' } } } });
    const reviewers = await this.prisma.staffUser.findMany({ where: { id: { in: invoices.flatMap((i) => i.payments.map((p) => p.reviewedById)).filter((x): x is string => !!x) } }, select: { id: true, firstName: true, lastName: true } });
    return invoices.map((i) => ({ ...i, payments: i.payments.map((p) => ({ ...p, reviewedBy: reviewers.find((r) => r.id === p.reviewedById) ?? null })) }));
  }
}

class InvoiceQuery extends PageQuery {
  @IsOptional() @IsEnum(InvoiceStatus) status?: InvoiceStatus;
}

@Controller('invoices')
export class InvoicesController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @RequirePermissions('billing.view')
  list(@Query() q: InvoiceQuery) {
    return this.billing.list(q);
  }
}

/** The simulated hosted payment page of the "test" gateway. */
@Controller('public/payments/test')
export class TestGatewayController {
  constructor(private readonly billing: BillingService, private readonly prisma: PrismaService, private readonly platform: PlatformPrisma) {}

  @Public()
  @Get(':id')
  async page(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    if (config.PAYMENT_GATEWAY !== 'test' || !currentContext()?.tenantId) throw new NotFoundException();
    const p = await this.prisma.payment.findUnique({ where: { id }, include: { invoice: true } });
    if (!p || p.method !== 'CARD') throw new NotFoundException('Payment not found');
    const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: requireTenantId() } });
    const link = (outcome: string) => `/api/public/payments/test/${id}/complete?outcome=${outcome}&sig=${sign(`${id}:${outcome}`)}`;
    const done = p.status !== 'PENDING';
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test payment</title>
<style>body{font-family:system-ui,sans-serif;background:#fafafa;color:#0a0a0a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}
main{background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:32px;width:min(420px,90vw)}h1{font-size:18px;margin:0 0 4px}p{color:#555;font-size:14px}
.amount{font-size:32px;font-weight:700;margin:24px 0;color:#0a0a0a}.row{display:flex;gap:12px}a{flex:1;text-align:center;padding:12px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px}
.pay{background:#0a0a0a;color:#fff}.decline{border:1px solid #0a0a0a;color:#0a0a0a}.note{margin-top:20px;font-size:12px;border-top:1px solid #eee;padding-top:12px}</style></head>
<body><main><h1>${esc(tenant.name)}</h1><p>Invoice ${esc(p.invoice.number)}</p><div class="amount">${esc(aed(p.amount))}</div>
${done ? `<p>This payment is already ${esc(p.status.toLowerCase())}.</p><div class="row"><a class="pay" href="/pay/return?payment=${id}">Back to the portal</a></div>`
    : `<div class="row"><a class="pay" href="${link('success')}">Pay now</a><a class="decline" href="${link('declined')}">Decline</a></div>`}
<p class="note">TEST GATEWAY: no card is charged and no money moves. A real payment gateway replaces this page once the merchant agreement is in place.</p></main></body></html>`);
  }

  @Public()
  @Get(':id/complete')
  async complete(@Param('id', ParseUUIDPipe) id: string, @Query('outcome') outcome: string, @Query('sig') sig: string, @Res() res: Response) {
    if (config.PAYMENT_GATEWAY !== 'test' || !currentContext()?.tenantId) throw new NotFoundException();
    if (!['success', 'declined'].includes(outcome) || !verifySignature(`${id}:${outcome}`, sig)) throw new ForbiddenException('Invalid payment confirmation');
    await this.billing.settleCard(id, outcome === 'success');
    res.redirect(302, `/pay/return?payment=${id}`);
  }
}

/** Renders invoice and receipt PDFs from the "invoice" and "receipt" document templates. */
@Processor(BILLING_QUEUE)
export class BillingProcessor extends WorkerHost {
  private readonly log = new Logger(BillingProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformPrisma,
    private readonly templates: TemplatesService,
    private readonly files: FilesService,
    private readonly tenants: TenantsService,
  ) {
    super();
  }

  async process(job: Job<BillingJob>) {
    await runForTenant(job.data.tenantId, () => this.render(job.data));
  }

  private async render(d: BillingJob) {
    const code = d.kind === 'invoice_pdf' ? 'invoice' : 'receipt';
    const tpl = await this.templates.findByCode(code);
    if (!tpl || !tpl.active || tpl.channel !== 'DOCUMENT') return this.log.warn(`Template "${code}" missing or inactive; no PDF for invoice ${d.invoiceId}`);
    const inv = await this.prisma.invoice.findUniqueOrThrow({ where: { id: d.invoiceId }, include: { payments: { where: { status: 'SUCCEEDED' }, orderBy: { createdAt: 'desc' }, take: 1 } } });
    const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: d.tenantId } });
    const [customer, company] = await Promise.all([
      inv.customerId ? this.prisma.customerUser.findUnique({ where: { id: inv.customerId } }) : null,
      inv.companyId ? this.prisma.company.findUnique({ where: { id: inv.companyId } }) : null,
    ]);
    const billing = this.tenants.billingOf(tenant);
    const lines = inv.lines as unknown as QuoteLine[];
    const money = (f: number) => toAed(f).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const linesHtml = `<table><thead><tr><th>Description</th><th style="text-align:end">Qty</th><th style="text-align:end">Unit (AED)</th><th style="text-align:end">Amount (AED)</th><th>VAT</th></tr></thead><tbody>${lines
      .map((l) => `<tr><td>${esc(l.description)}</td><td style="text-align:end">${l.quantity}</td><td style="text-align:end">${money(l.unitAmount)}</td><td style="text-align:end">${money(l.amount)}</td><td>${l.vatable ? `${Number(inv.vatRate)}%` : '—'}</td></tr>`)
      .join('')}</tbody></table>`;
    const paid = inv.payments[0];
    const ctx = {
      tenant: { name: tenant.name, nameAr: tenant.nameAr ?? tenant.name },
      billing: { trn: billing.trn ?? '', bankName: billing.bankName ?? '', bankAccountName: billing.bankAccountName ?? '', bankIban: billing.bankIban ?? '', bankSwift: billing.bankSwift ?? '' },
      invoice: {
        number: inv.number, status: inv.status, issuedAt: inv.issuedAt.toISOString(), paidAt: inv.paidAt?.toISOString() ?? '',
        subtotal: toAed(inv.subtotal), discount: toAed(inv.discount), vatRate: Number(inv.vatRate), vatAmount: toAed(inv.vatAmount), total: toAed(inv.total), promoCode: inv.promoCode ?? '',
        paymentMethod: paid ? (paid.method === 'CARD' ? 'Card' : 'Bank transfer') : '', paymentReference: paid?.gatewayRef ?? paid?.reference ?? '',
      },
      customer: { name: customer ? `${customer.firstName} ${customer.lastName}` : '', email: customer?.email ?? '' },
      company: { name: company?.name ?? '', licenceNumber: company?.licenceNumber ?? '' },
      today: new Date().toISOString().slice(0, 10),
      blocks: { lines: linesHtml },
    };
    const out = this.templates.renderTemplate(tpl, ctx, this.tenants.brandingOf(tenant));
    const pdf = await this.templates.toPdf(out.html!);
    const file = await this.files.storeBuffer({
      buffer: pdf ?? Buffer.from(out.html!, 'utf8'), name: `${inv.number} ${d.kind === 'invoice_pdf' ? 'invoice' : 'receipt'}.${pdf ? 'pdf' : 'html'}`,
      mimeType: pdf ? 'application/pdf' : 'text/html', customerId: inv.customerId ?? undefined,
    });
    await this.prisma.invoice.update({ where: { id: inv.id }, data: d.kind === 'invoice_pdf' ? { invoiceFileId: file.id } : { receiptFileId: file.id } });
  }
}

@Module({
  imports: [BullModule.registerQueue({ name: BILLING_QUEUE }), TenantsModule, TemplatesModule, FilesModule, WorkflowModule],
  controllers: [InvoicesController, TestGatewayController],
  providers: [BillingService, BillingProcessor],
  exports: [BillingService],
})
export class BillingModule {}
