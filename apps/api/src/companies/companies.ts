import { Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { CompanyStatus, CustomerStatus, Prisma } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { SessionService } from '../auth/session.service';
import { BillingModule, BillingService } from '../billing/billing';
import { AuthUser, CurrentUser, RequirePermissions } from '../common/decorators';
import { pageArgs, PageQuery } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { WorkflowModule } from '../workflow/requests';
import { WorkQueries } from '../workflow/requests';

class CompanyQuery extends PageQuery {
  @IsOptional() @IsEnum(CompanyStatus) status?: CompanyStatus;
}

class CustomerQuery extends PageQuery {
  @IsOptional() @IsEnum(CustomerStatus) status?: CustomerStatus;
}

class CustomerStatusDto {
  @IsEnum(CustomerStatus) status: CustomerStatus;
}

/** The company register and customer accounts as staff see them (M07 basic). */
@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly sessions: SessionService) {}

  async list(q: CompanyQuery) {
    const where: Prisma.CompanyWhereInput = {
      status: q.status,
      OR: q.search ? [{ name: { contains: q.search, mode: 'insensitive' } }, { licenceNumber: { contains: q.search, mode: 'insensitive' } }, { email: { contains: q.search, mode: 'insensitive' } }] : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.company.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q), include: { _count: { select: { people: true, users: true, requests: true } } } }),
      this.prisma.company.count({ where }),
    ]);
    const items = await this.prisma.masterItem.findMany({ where: { id: { in: rows.flatMap((r) => [r.legalFormId, r.packageId]).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
    return {
      items: rows.map((r) => ({ ...r, legalForm: items.find((i) => i.id === r.legalFormId)?.name ?? null, package: items.find((i) => i.id === r.packageId)?.name ?? null })),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  /** Everything about one company: people (with KYC files), activities, portal users, requests and issued documents. */
  async get(id: string) {
    const c = await this.prisma.company.findUnique({ where: { id }, include: { people: { orderBy: { sortOrder: 'asc' } }, activities: true, users: { include: { customer: { select: { id: true, firstName: true, lastName: true, email: true } } } } } });
    if (!c) throw new NotFoundException('Company not found');
    const details = c.details as {
      business?: { countryIds?: string[] }; addons?: string[]; remarks?: string | null;
      naming?: { reserved?: boolean; reservedName?: string; reservationFileId?: string; language?: string; names?: string[]; translation?: string; translatedName?: string };
    };
    type PD = { passportFileId?: string; passportSpecialFileId?: string; photoFileId?: string; coiFileId?: string; throughKey?: string; key?: string; placeOfBirthId?: string; addressCountryId?: string; passportCountryId?: string };
    const pd = (p: (typeof c.people)[number]) => (p.details ?? {}) as PD;
    const ids = [
      c.legalFormId, c.packageId, ...c.activities.map((a) => a.activityId), ...c.people.flatMap((p) => [p.countryId, pd(p).placeOfBirthId, pd(p).addressCountryId, pd(p).passportCountryId]), ...(details.business?.countryIds ?? []),
    ].filter((x): x is string => !!x);
    const fileIds = [...c.people.flatMap((p) => Object.values((p.details as Record<string, unknown>) ?? {})), details.naming?.reservationFileId].filter((v): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v));
    const [items, addons, requests, documents, invoices, files] = await Promise.all([
      this.prisma.masterItem.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, name: true, attributes: true } }),
      this.prisma.masterItem.findMany({ where: { typeKey: 'fee', code: { in: details.addons ?? [] } }, select: { code: true, name: true } }),
      this.prisma.request.findMany({ where: { companyId: id }, orderBy: { createdAt: 'desc' }, select: { id: true, number: true, status: true, submittedAt: true, service: { select: { name: true } } } }),
      this.prisma.generatedDocument.findMany({ where: { request: { companyId: id } }, orderBy: { createdAt: 'desc' }, include: { request: { select: { number: true } } } }),
      this.prisma.invoice.findMany({ where: { companyId: id }, orderBy: { issuedAt: 'desc' }, select: { id: true, number: true, status: true, total: true, issuedAt: true, paidAt: true, invoiceFileId: true, receiptFileId: true } }),
      this.prisma.fileObject.findMany({ where: { id: { in: fileIds } }, select: { id: true, originalName: true, mimeType: true } }),
    ]);
    const name = (x?: string | null) => items.find((i) => i.id === x)?.name ?? null;
    const file = (fid?: string) => (fid ? files.find((f) => f.id === fid) ?? null : null);
    return {
      ...c,
      legalForm: name(c.legalFormId), package: name(c.packageId),
      activities: c.activities.map((a) => {
        const it = items.find((i) => i.id === a.activityId);
        return { id: a.activityId, code: it?.code ?? null, name: it?.name ?? null, isPrimary: a.isPrimary, riskLevel: (it?.attributes as { riskLevel?: string } | undefined)?.riskLevel ?? null };
      }),
      people: c.people.map((p) => {
        const d = pd(p);
        const via = d.throughKey ? c.people.find((x) => (x.details as { key?: string }).key === d.throughKey) : null;
        return {
          ...p, sharePercent: p.sharePercent === null ? null : Number(p.sharePercent), country: name(p.countryId),
          placeOfBirth: name(d.placeOfBirthId), addressCountry: name(d.addressCountryId), passportCountry: name(d.passportCountryId),
          through: via ? (via.kind === 'CORPORATE' ? via.corporateName : `${via.firstName} ${via.lastName}`) : null,
          files: { passport: file(d.passportFileId), passportSpecial: file(d.passportSpecialFileId), photo: file(d.photoFileId), coi: file(d.coiFileId) },
        };
      }),
      operatingCountries: (details.business?.countryIds ?? []).map((x) => name(x)).filter(Boolean),
      addonNames: (details.addons ?? []).map((code) => addons.find((a) => a.code === code)?.name ?? code),
      naming: details.naming ? { ...details.naming, reservationFile: file(details.naming.reservationFileId) } : null,
      remarks: details.remarks ?? null,
      requests, documents: documents.map((d) => ({ id: d.id, name: d.name, fileId: d.fileId, createdAt: d.createdAt, verifyCode: d.verifyCode, revokedAt: d.revokedAt, requestNumber: d.request.number })), invoices,
    };
  }

  async customers(q: CustomerQuery) {
    const where: Prisma.CustomerUserWhereInput = {
      status: q.status,
      OR: q.search ? [{ email: { contains: q.search, mode: 'insensitive' } }, { firstName: { contains: q.search, mode: 'insensitive' } }, { lastName: { contains: q.search, mode: 'insensitive' } }] : undefined,
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.customerUser.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q), include: { companies: { include: { company: { select: { id: true, name: true } } } }, _count: { select: { applications: true, requests: true } } } }),
      this.prisma.customerUser.count({ where }),
    ]);
    return { items: items.map(({ keycloakId: _k, ...c }) => c), total, page: q.page, pageSize: q.pageSize };
  }

  /** Deactivating a customer signs them out of the portal everywhere. */
  async setCustomerStatus(id: string, status: CustomerStatus) {
    const before = await this.prisma.customerUser.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Customer not found');
    const c = await this.prisma.customerUser.update({ where: { id }, data: { status } });
    if (status === 'INACTIVE') await this.sessions.destroyAllForUser(id);
    await this.audit.record({ action: status === 'INACTIVE' ? 'customer.deactivated' : 'customer.reactivated', entityType: 'CustomerUser', entityId: id, summary: `${status === 'INACTIVE' ? 'Deactivated' : 'Reactivated'} portal account ${c.email}`, before: { status: before.status }, after: { status } });
    return c;
  }
}

@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  @RequirePermissions('companies.view')
  list(@Query() q: CompanyQuery) {
    return this.companies.list(q);
  }

  @Get(':id')
  @RequirePermissions('companies.view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.companies.get(id);
  }
}

@Controller('customers')
export class CustomersController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  @RequirePermissions('customers.view')
  list(@Query() q: CustomerQuery) {
    return this.companies.customers(q);
  }

  @Patch(':id')
  @RequirePermissions('customers.manage')
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CustomerStatusDto) {
    return this.companies.setCustomerStatus(id, dto.status);
  }
}

/** Panels on the back-office request page; anyone who may open the request may see them. */
@Controller('requests')
export class RequestPanelsController {
  constructor(private readonly queries: WorkQueries, private readonly companies: CompaniesService, private readonly billing: BillingService, private readonly prisma: PrismaService) {}

  @Get(':id/billing')
  async billingPanel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.queries.assertCanView(id, user);
    return this.billing.forRequest(id);
  }

  @Get(':id/company')
  async companyPanel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.queries.assertCanView(id, user);
    const r = await this.prisma.request.findUnique({ where: { id }, select: { companyId: true } });
    return r?.companyId ? this.companies.get(r.companyId) : null;
  }
}

@Module({
  imports: [WorkflowModule, BillingModule],
  controllers: [CompaniesController, CustomersController, RequestPanelsController],
  providers: [CompaniesService],
})
export class CompaniesModule {}
