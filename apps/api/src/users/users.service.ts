import { requireTenantId } from '../common/request-context';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, StaffUser } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { SessionService } from '../auth/session.service';
import { SUPER_ADMIN_ROLE } from '../auth/permissions';
import { AuthUser } from '../common/decorators';
import { businessToday } from '../common/dates';
import { pageArgs } from '../common/pagination';
import { KeycloakAdminService } from '../keycloak/keycloak-admin.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto, UpdateMeDto, UpdateUserDto, UserListQuery } from './users.dto';

const userInclude = {
  roles: { include: { role: { select: { id: true, code: true, name: true, group: true } } } },
} satisfies Prisma.StaffUserInclude;

type UserWithRoles = Prisma.StaffUserGetPayload<{ include: typeof userInclude }>;

const snapshot = (u: StaffUser | UserWithRoles) => ({
  email: u.email, firstName: u.firstName, lastName: u.lastName, phone: u.phone, designation: u.designation,
  status: u.status, availability: u.availability, performsTasks: u.performsTasks,
});

@Injectable()
export class UsersService {
  private readonly log = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly keycloak: KeycloakAdminService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly notifications: NotificationsService,
  ) {}

  private async onLeaveToday(userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const today = businessToday();
    const leaves = await this.prisma.leave.findMany({
      where: { userId: { in: userIds }, startDate: { lte: today }, endDate: { gte: today } },
      select: { userId: true },
    });
    return new Set(leaves.map((l) => l.userId));
  }

  private present(u: UserWithRoles, onLeave: boolean) {
    const { keycloakId: _k, roles, ...rest } = u;
    return { ...rest, roles: roles.map((r) => r.role), onLeaveToday: onLeave };
  }

  async list(q: UserListQuery) {
    const where: Prisma.StaffUserWhereInput = {
      status: q.status,
      roles: q.roleId ? { some: { roleId: q.roleId } } : undefined,
      OR: q.search
        ? [
            { email: { contains: q.search, mode: 'insensitive' } },
            { firstName: { contains: q.search, mode: 'insensitive' } },
            { lastName: { contains: q.search, mode: 'insensitive' } },
            { designation: { contains: q.search, mode: 'insensitive' } },
          ]
        : undefined,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.staffUser.findMany({ where, include: userInclude, orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }], ...pageArgs(q) }),
      this.prisma.staffUser.count({ where }),
    ]);
    const leave = await this.onLeaveToday(rows.map((r) => r.id));
    return { items: rows.map((r) => this.present(r, leave.has(r.id))), total, page: q.page, pageSize: q.pageSize };
  }

  private async findOrThrow(id: string): Promise<UserWithRoles> {
    const user = await this.prisma.staffUser.findUnique({ where: { id }, include: userInclude });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async get(id: string) {
    const user = await this.findOrThrow(id);
    const leave = await this.onLeaveToday([id]);
    return this.present(user, leave.has(id));
  }

  /** Only super admins may grant the super admin role. */
  private async assertAssignable(roleIds: string[], actor: AuthUser) {
    if (!roleIds.length) return;
    const roles = await this.prisma.role.findMany({ where: { id: { in: roleIds } } });
    if (roles.length !== new Set(roleIds).size) throw new BadRequestException('One or more roles do not exist');
    if (roles.some((r) => r.code === SUPER_ADMIN_ROLE) && !actor.isSuperAdmin) {
      throw new ForbiddenException('Only a super admin can grant the Super Admin role');
    }
  }

  private async activeSuperAdminCount(excludeUserId?: string) {
    return this.prisma.staffUser.count({
      where: { status: { not: 'INACTIVE' }, id: excludeUserId ? { not: excludeUserId } : undefined, roles: { some: { role: { code: SUPER_ADMIN_ROLE } } } },
    });
  }

  /** Links an existing staff record to its Keycloak account (bootstrap users are linked by email). */
  private async ensureKeycloakId(user: StaffUser): Promise<string> {
    if (user.keycloakId) return user.keycloakId;
    const kc = await this.keycloak.findByEmail(user.email);
    if (!kc) throw new BadRequestException('This user has no login account yet');
    await this.prisma.staffUser.update({ where: { id: user.id }, data: { keycloakId: kc.id } });
    return kc.id;
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    const roleIds = [...new Set(dto.roleIds ?? [])];
    if (roleIds.length && !actor.permissions.includes('users.assign_roles')) {
      throw new ForbiddenException('You cannot assign roles');
    }
    await this.assertAssignable(roleIds, actor);
    if (await this.prisma.staffUser.findFirst({ where: { email: dto.email } })) {
      throw new ConflictException('A staff user with this email already exists');
    }

    const keycloakId = await this.keycloak.createUser({ email: dto.email, firstName: dto.firstName, lastName: dto.lastName });
    let user: UserWithRoles;
    try {
      user = await this.prisma.staffUser.create({
        data: {
          tenantId: requireTenantId(), email: dto.email, firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone, designation: dto.designation,
          performsTasks: dto.performsTasks ?? true, status: 'INVITED', keycloakId,
          roles: { create: roleIds.map((roleId) => ({ roleId })) },
        },
        include: userInclude,
      });
    } catch (err) {
      await this.keycloak.deleteUser(keycloakId).catch(() => undefined);
      throw err;
    }

    let inviteSent = false;
    if (dto.sendInvite !== false) {
      try {
        await this.keycloak.sendActionsEmail(keycloakId, ['VERIFY_EMAIL', 'UPDATE_PASSWORD']);
        inviteSent = true;
      } catch (err) {
        this.log.warn(`Invite email failed for ${dto.email}: ${(err as Error).message}`);
      }
    }

    await this.audit.record({
      action: 'user.created', entityType: 'StaffUser', entityId: user.id,
      summary: `Invited ${user.email}${roleIds.length ? ` with ${roleIds.length} role(s)` : ''}`,
      after: { ...snapshot(user), roles: user.roles.map((r) => r.role.code) },
    });
    await this.notifications.notify(user.id, {
      type: 'welcome', title: 'Welcome to the SWB back office',
      body: 'Your staff account is ready. Your roles decide which screens you can use.', link: '/dashboard',
    });
    return { ...this.present(user, false), inviteSent };
  }

  async update(id: string, dto: UpdateUserDto | UpdateMeDto) {
    const before = await this.findOrThrow(id);
    const user = await this.prisma.staffUser.update({ where: { id }, data: dto, include: userInclude });
    if ((dto.firstName || dto.lastName) && user.keycloakId) {
      await this.keycloak.updateProfile(user.keycloakId, { firstName: user.firstName, lastName: user.lastName });
    }
    await this.audit.record({ action: 'user.updated', entityType: 'StaffUser', entityId: id, summary: `Updated ${user.email}`, before: snapshot(before), after: snapshot(user) });
    return this.get(id);
  }

  async setRoles(id: string, roleIds: string[], actor: AuthUser) {
    const unique = [...new Set(roleIds)];
    const before = await this.findOrThrow(id);
    await this.assertAssignable(unique, actor);

    const beforeCodes = before.roles.map((r) => r.role.code).sort();
    const touchesSuperAdmin = beforeCodes.includes(SUPER_ADMIN_ROLE) || (await this.prisma.role.count({ where: { id: { in: unique }, code: SUPER_ADMIN_ROLE } })) > 0;
    if (touchesSuperAdmin && !actor.isSuperAdmin) throw new ForbiddenException('Only a super admin can change a super admin\'s roles');

    const willBeSuper = (await this.prisma.role.count({ where: { id: { in: unique }, code: SUPER_ADMIN_ROLE } })) > 0;
    if (beforeCodes.includes(SUPER_ADMIN_ROLE) && !willBeSuper && (await this.activeSuperAdminCount(id)) === 0) {
      throw new BadRequestException('At least one active super admin must remain');
    }

    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: id, roleId: { notIn: unique } } }),
      this.prisma.userRole.createMany({ data: unique.map((roleId) => ({ userId: id, roleId })), skipDuplicates: true }),
    ]);
    const after = await this.findOrThrow(id);
    const afterCodes = after.roles.map((r) => r.role.code).sort();
    if (beforeCodes.join() !== afterCodes.join()) {
      await this.audit.record({
        action: 'user.roles_changed', entityType: 'StaffUser', entityId: id,
        summary: `Roles of ${after.email} changed`, before: { roles: beforeCodes }, after: { roles: afterCodes },
      });
      await this.notifications.notify(id, {
        type: 'roles_changed', title: 'Your roles were updated',
        body: `You now have: ${after.roles.map((r) => r.role.name).join(', ') || 'no roles'}.`, link: '/profile',
      });
    }
    return this.get(id);
  }

  async deactivate(id: string, actor: AuthUser) {
    if (id === actor.id) throw new BadRequestException('You cannot deactivate your own account');
    const user = await this.findOrThrow(id);
    if (user.status === 'INACTIVE') return this.get(id);
    const isSuper = user.roles.some((r) => r.role.code === SUPER_ADMIN_ROLE);
    if (isSuper && !actor.isSuperAdmin) throw new ForbiddenException('Only a super admin can deactivate a super admin');
    if (isSuper && (await this.activeSuperAdminCount(id)) === 0) throw new BadRequestException('At least one active super admin must remain');

    await this.prisma.staffUser.update({ where: { id }, data: { status: 'INACTIVE', availability: 'AWAY' } });
    if (user.keycloakId) {
      await this.keycloak.setEnabled(user.keycloakId, false);
      await this.keycloak.logoutAllSessions(user.keycloakId).catch(() => undefined);
    }
    const ended = await this.sessions.destroyAllForUser(id);
    await this.audit.record({
      action: 'user.deactivated', entityType: 'StaffUser', entityId: id,
      summary: `Deactivated ${user.email} (${ended} session(s) ended)`, before: { status: user.status }, after: { status: 'INACTIVE' },
    });
    return this.get(id);
  }

  async activate(id: string) {
    const user = await this.findOrThrow(id);
    if (user.status !== 'INACTIVE') return this.get(id);
    const status = user.lastLoginAt ? 'ACTIVE' : 'INVITED';
    await this.prisma.staffUser.update({ where: { id }, data: { status, availability: 'AVAILABLE' } });
    const kcId = await this.ensureKeycloakId(user);
    await this.keycloak.setEnabled(kcId, true);
    await this.audit.record({ action: 'user.activated', entityType: 'StaffUser', entityId: id, summary: `Reactivated ${user.email}`, before: { status: 'INACTIVE' }, after: { status } });
    return this.get(id);
  }

  async resendInvite(id: string) {
    const user = await this.findOrThrow(id);
    if (user.status !== 'INVITED') throw new BadRequestException('Only invited users can be sent an invite');
    const kcId = await this.ensureKeycloakId(user);
    await this.keycloak.sendActionsEmail(kcId, ['VERIFY_EMAIL', 'UPDATE_PASSWORD']);
    await this.audit.record({ action: 'user.invite_sent', entityType: 'StaffUser', entityId: id, summary: `Invite re-sent to ${user.email}` });
    return { sent: true };
  }

  async sendPasswordReset(id: string) {
    const user = await this.findOrThrow(id);
    if (user.status === 'INACTIVE') throw new BadRequestException('Reactivate the user first');
    const kcId = await this.ensureKeycloakId(user);
    await this.keycloak.sendActionsEmail(kcId, ['UPDATE_PASSWORD']);
    await this.audit.record({ action: 'user.password_reset_sent', entityType: 'StaffUser', entityId: id, summary: `Password reset email sent to ${user.email}` });
    return { sent: true };
  }

  /** Self-service profile edits; the DTO only allows names, phone, language and availability. */
  async updateMe(actor: AuthUser, dto: UpdateMeDto) {
    return this.update(actor.id, dto);
  }

  async setAvatar(actor: AuthUser, fileId: string | null) {
    if (fileId) {
      const file = await this.prisma.fileObject.findUnique({ where: { id: fileId } });
      if (!file || file.uploadedById !== actor.id) throw new BadRequestException('Upload the image first');
      if (!file.mimeType.startsWith('image/')) throw new BadRequestException('Avatar must be an image');
    }
    await this.prisma.staffUser.update({ where: { id: actor.id }, data: { avatarFileId: fileId } });
    await this.audit.record({ action: 'user.avatar_changed', entityType: 'StaffUser', entityId: actor.id, summary: `${actor.email} ${fileId ? 'changed' : 'removed'} their photo` });
    return this.get(actor.id);
  }
}
