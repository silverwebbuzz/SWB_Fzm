import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CompanyUserRole, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { StaffClaims } from '../auth/oidc.service';
import { AuthCustomer } from '../common/decorators';
import { requireTenantId } from '../common/request-context';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformPrisma, PrismaService } from '../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants';

export class CustomerLoginError extends Error {
  constructor(readonly code: 'no_email' | 'email_not_verified' | 'inactive' | 'account_mismatch') {
    super(code);
  }
}

export interface Preferences {
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  marketing: boolean;
}
export const DEFAULT_PREFERENCES: Preferences = { email: true, sms: false, whatsapp: false, marketing: false };

/** Customer accounts and company membership (who may see and act for which company). */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformPrisma,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** First sign-in creates the account; invitations sent to the same email are accepted. */
  async resolveLogin(claims: StaffClaims) {
    const email = claims.email?.toLowerCase();
    if (!email) throw new CustomerLoginError('no_email');
    if (claims.email_verified === false) throw new CustomerLoginError('email_not_verified');
    let c = (await this.prisma.customerUser.findFirst({ where: { keycloakId: claims.sub } })) ?? (await this.prisma.customerUser.findFirst({ where: { email } }));
    if (c?.keycloakId && c.keycloakId !== claims.sub) throw new CustomerLoginError('account_mismatch');
    if (c?.status === 'INACTIVE') throw new CustomerLoginError('inactive');
    if (!c) {
      c = await this.prisma.customerUser.create({
        data: { tenantId: requireTenantId(), keycloakId: claims.sub, email, firstName: claims.given_name?.trim() || email.split('@')[0], lastName: claims.family_name?.trim() || '', preferences: { ...DEFAULT_PREFERENCES } },
      });
      await this.audit.record({ action: 'customer.registered', entityType: 'CustomerUser', entityId: c.id, summary: `${email} created a portal account`, actor: { id: c.id, email: `customer:${email}` } });
    } else {
      c = await this.prisma.customerUser.update({ where: { id: c.id }, data: { keycloakId: claims.sub, lastLoginAt: new Date() } });
    }
    const invites = await this.prisma.companyUser.findMany({ where: { invitedEmail: email, customerId: null } });
    for (const i of invites) {
      const already = await this.prisma.companyUser.findFirst({ where: { companyId: i.companyId, customerId: c.id } });
      if (already) await this.prisma.companyUser.delete({ where: { id: i.id } });
      else await this.prisma.companyUser.update({ where: { id: i.id }, data: { customerId: c.id, invitedEmail: null } });
    }
    return c;
  }

  async me(customer: AuthCustomer) {
    const c = await this.prisma.customerUser.findUniqueOrThrow({ where: { id: customer.id } });
    return {
      id: c.id, email: c.email, firstName: c.firstName, lastName: c.lastName, phone: c.phone, locale: c.locale,
      preferences: { ...DEFAULT_PREFERENCES, ...((c.preferences as Partial<Preferences>) ?? {}) }, createdAt: c.createdAt,
    };
  }

  async updateMe(customer: AuthCustomer, dto: { firstName?: string; lastName?: string; phone?: string; locale?: string; preferences?: Partial<Preferences> }) {
    const before = await this.me(customer);
    await this.prisma.customerUser.update({
      where: { id: customer.id },
      data: {
        firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone === undefined ? undefined : dto.phone || null, locale: dto.locale,
        preferences: dto.preferences ? ({ ...before.preferences, ...dto.preferences } as Prisma.InputJsonValue) : undefined,
      },
    });
    const after = await this.me(customer);
    await this.audit.record({ action: 'customer.profile_updated', entityType: 'CustomerUser', entityId: customer.id, summary: 'Updated profile and preferences', before, after });
    return after;
  }

  /** Company ids the customer belongs to, with their role. */
  async memberships(customerId: string) {
    return this.prisma.companyUser.findMany({ where: { customerId }, select: { companyId: true, role: true } });
  }

  async roleIn(companyId: string, customerId: string): Promise<CompanyUserRole | null> {
    const m = await this.prisma.companyUser.findFirst({ where: { companyId, customerId }, select: { role: true } });
    return m?.role ?? null;
  }

  async requireMember(companyId: string, customer: AuthCustomer, manage = false) {
    const role = await this.roleIn(companyId, customer.id);
    if (!role) throw new NotFoundException('Company not found');
    if (manage && role === 'MEMBER') throw new ForbiddenException('Only the company’s owners and admins can manage users');
    return role;
  }

  async users(companyId: string, customer: AuthCustomer) {
    await this.requireMember(companyId, customer);
    const rows = await this.prisma.companyUser.findMany({ where: { companyId }, include: { customer: { select: { id: true, firstName: true, lastName: true, email: true, lastLoginAt: true } } }, orderBy: { createdAt: 'asc' } });
    return rows.map((r) => ({ id: r.id, role: r.role, invitedEmail: r.invitedEmail, createdAt: r.createdAt, customer: r.customer, pending: !r.customerId }));
  }

  async invite(companyId: string, customer: AuthCustomer, dto: { email: string; role: CompanyUserRole }) {
    const myRole = await this.requireMember(companyId, customer, true);
    if (dto.role === 'OWNER' && myRole !== 'OWNER') throw new ForbiddenException('Only owners can add owners');
    const email = dto.email.toLowerCase();
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const existing = await this.prisma.customerUser.findFirst({ where: { email } });
    if (existing && (await this.prisma.companyUser.findFirst({ where: { companyId, customerId: existing.id } }))) throw new ConflictException('This person already has access');
    if (await this.prisma.companyUser.findFirst({ where: { companyId, invitedEmail: email } })) throw new ConflictException('This person was already invited');
    const row = await this.prisma.companyUser.create({
      data: { tenantId: requireTenantId(), companyId, role: dto.role, invitedById: customer.id, ...(existing ? { customerId: existing.id } : { invitedEmail: email }) },
    });
    const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: requireTenantId() } });
    const portal = TenantsService.portalUrlOf(tenant);
    await this.notifications.sendMail({
      to: email,
      subject: `You now have access to ${company.name}`,
      text: `Hello,\n\n${customer.firstName} ${customer.lastName} gave you ${dto.role.toLowerCase()} access to ${company.name} on the ${tenant.name} customer portal.\n\n${existing ? 'Sign in' : 'Create your account with this email address'} at ${portal} to see the company, its requests and documents.\n\n${tenant.name}`,
    });
    await this.audit.record({ action: 'company_user.invited', entityType: 'Company', entityId: companyId, summary: `${customer.email} gave ${email} ${dto.role.toLowerCase()} access to ${company.name}` });
    return row;
  }

  async removeUser(companyId: string, membershipId: string, customer: AuthCustomer) {
    const myRole = await this.requireMember(companyId, customer, true);
    const row = await this.prisma.companyUser.findFirst({ where: { id: membershipId, companyId } });
    if (!row) throw new NotFoundException('User not found');
    if (row.role === 'OWNER') {
      if (myRole !== 'OWNER') throw new ForbiddenException('Only owners can remove owners');
      const owners = await this.prisma.companyUser.count({ where: { companyId, role: 'OWNER', customerId: { not: null } } });
      if (owners <= 1 && row.customerId) throw new BadRequestException('A company needs at least one owner');
    }
    await this.prisma.companyUser.delete({ where: { id: row.id } });
    await this.audit.record({ action: 'company_user.removed', entityType: 'Company', entityId: companyId, summary: `${customer.email} removed ${row.invitedEmail ?? row.customerId} from the company` });
  }
}
