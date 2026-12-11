import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/decorators';
import type { StaffClaims } from './oidc.service';
import { PERMISSION_CATALOG, SUPER_ADMIN_ROLE } from './permissions';

export class LoginError extends Error {
  constructor(readonly code: 'not_provisioned' | 'inactive' | 'account_mismatch' | 'no_email') {
    super(code);
  }
}

/** Maps a Keycloak identity to a staff user and works out their effective permissions. */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveLogin(claims: StaffClaims) {
    const email = claims.email?.toLowerCase();
    if (!email) throw new LoginError('no_email');
    const user =
      (await this.prisma.staffUser.findFirst({ where: { keycloakId: claims.sub } })) ??
      (await this.prisma.staffUser.findFirst({ where: { email } }));
    if (!user) throw new LoginError('not_provisioned');
    if (user.keycloakId && user.keycloakId !== claims.sub) throw new LoginError('account_mismatch');
    if (user.status === 'INACTIVE') throw new LoginError('inactive');

    return this.prisma.staffUser.update({
      where: { id: user.id },
      data: { keycloakId: claims.sub, status: 'ACTIVE', lastLoginAt: new Date() },
    });
  }

  async loadAuthUser(userId: string): Promise<Omit<AuthUser, 'sessionId' | 'tenantId'> | null> {
    const user = await this.prisma.staffUser.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: { include: { permissions: true } } } } },
    });
    if (!user || user.status === 'INACTIVE') return null;
    const roles = user.roles.map((ur) => ur.role);
    const isSuperAdmin = roles.some((r) => r.code === SUPER_ADMIN_ROLE);
    const permissions = isSuperAdmin
      ? PERMISSION_CATALOG.map((p) => p.code as string)
      : [...new Set(roles.flatMap((r) => r.permissions.map((p) => p.permissionCode)))].sort();
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      locale: user.locale,
      availability: user.availability,
      avatarFileId: user.avatarFileId,
      roles: roles.map((r) => ({ id: r.id, code: r.code, name: r.name })),
      permissions,
      isSuperAdmin,
    };
  }
}
