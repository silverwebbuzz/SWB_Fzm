import { requireTenantId } from '../common/request-context';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { PERMISSION_CATALOG, SUPER_ADMIN_ROLE } from '../auth/permissions';
import { PrismaService } from '../prisma/prisma.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RoleDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @Matches(/^[a-z][a-z0-9_]{2,49}$/, { message: 'code must be 3-50 lowercase letters, digits or underscores' })
  code: string;
  @Transform(trim) @IsString() @Length(2, 80) name: string;
  @Transform(trim) @IsString() @Length(2, 60) group: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MaxLength(300) description?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() parentId?: string | null;
  @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) permissions: string[];
}

export class UpdateRoleDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 80) name?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(2, 60) group?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Transform(trim) @IsString() @MaxLength(300) description?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() parentId?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) permissions?: string[];
}

const VALID = new Set<string>(PERMISSION_CATALOG.map((p) => p.code));

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  catalog() {
    const modules = new Map<string, { code: string; description: string }[]>();
    for (const p of PERMISSION_CATALOG) modules.set(p.module, [...(modules.get(p.module) ?? []), { code: p.code, description: p.description }]);
    return [...modules.entries()].map(([module, permissions]) => ({ module, permissions }));
  }

  async list() {
    const roles = await this.prisma.role.findMany({
      include: { permissions: { select: { permissionCode: true } }, parent: { select: { id: true, name: true } }, _count: { select: { users: true } } },
      orderBy: [{ group: 'asc' }, { name: 'asc' }],
    });
    return roles.map(({ permissions, _count, ...r }) => ({
      ...r,
      permissions: r.code === SUPER_ADMIN_ROLE ? [...VALID] : permissions.map((p) => p.permissionCode),
      userCount: _count.users,
    }));
  }

  async get(id: string) {
    const role = (await this.list()).find((r) => r.id === id);
    if (!role) throw new NotFoundException('Role not found');
    const users = await this.prisma.staffUser.findMany({
      where: { roles: { some: { roleId: id } } },
      select: { id: true, firstName: true, lastName: true, email: true, status: true },
      orderBy: { firstName: 'asc' },
      take: 200,
    });
    return { ...role, users };
  }

  async groups() {
    const rows = await this.prisma.role.findMany({ distinct: ['group'], select: { group: true }, orderBy: { group: 'asc' } });
    return rows.map((r) => r.group);
  }

  private checkPermissions(codes: string[]) {
    const bad = codes.filter((c) => !VALID.has(c));
    if (bad.length) throw new BadRequestException(`Unknown permissions: ${bad.join(', ')}`);
    return [...new Set(codes)];
  }

  /** A role cannot report to itself or to one of its own descendants. */
  private async checkParent(roleId: string | null, parentId: string | null | undefined) {
    if (!parentId) return;
    let cursor: string | null = parentId;
    for (let depth = 0; cursor && depth < 50; depth++) {
      if (cursor === roleId) throw new BadRequestException('A role cannot report to itself or to a role below it');
      const parent: { parentId: string | null } | null = await this.prisma.role.findUnique({ where: { id: cursor }, select: { parentId: true } });
      if (!parent) throw new BadRequestException('Parent role not found');
      cursor = parent.parentId;
    }
  }

  async create(dto: RoleDto) {
    if (dto.code === SUPER_ADMIN_ROLE) throw new ConflictException('That code is reserved');
    const permissions = this.checkPermissions(dto.permissions);
    await this.checkParent(null, dto.parentId);
    const role = await this.prisma.role.create({
      data: {
        tenantId: requireTenantId(),
        code: dto.code, name: dto.name, group: dto.group, description: dto.description, parentId: dto.parentId ?? null,
        permissions: { create: permissions.map((permissionCode) => ({ permissionCode })) },
      },
    });
    await this.audit.record({ action: 'role.created', entityType: 'Role', entityId: role.id, summary: `Created role ${role.name}`, after: { ...dto, permissions } });
    return this.get(role.id);
  }

  async update(id: string, dto: UpdateRoleDto) {
    const before = await this.get(id);
    if (before.code === SUPER_ADMIN_ROLE && (dto.permissions || dto.parentId !== undefined)) {
      throw new ForbiddenException('The Super Admin role always has every permission');
    }
    await this.checkParent(id, dto.parentId);
    const permissions = dto.permissions ? this.checkPermissions(dto.permissions) : undefined;
    await this.prisma.$transaction(async (tx) => {
      await tx.role.update({ where: { id }, data: { name: dto.name, group: dto.group, description: dto.description, parentId: dto.parentId } });
      if (permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.rolePermission.createMany({ data: permissions.map((permissionCode) => ({ roleId: id, permissionCode })) });
      }
    });
    const after = await this.get(id);
    const pick = (r: typeof before) => ({ name: r.name, group: r.group, description: r.description, parentId: r.parentId, permissions: [...r.permissions].sort() });
    await this.audit.record({ action: 'role.updated', entityType: 'Role', entityId: id, summary: `Updated role ${after.name}`, before: pick(before), after: pick(after) });
    return after;
  }

  async remove(id: string) {
    const role = await this.get(id);
    if (role.isSystem) throw new ForbiddenException('System roles cannot be deleted');
    if (role.userCount > 0) throw new ConflictException(`Remove this role from ${role.userCount} user(s) first`);
    await this.prisma.role.delete({ where: { id } });
    await this.audit.record({ action: 'role.deleted', entityType: 'Role', entityId: id, summary: `Deleted role ${role.name}`, before: { code: role.code, name: role.name, permissions: role.permissions } });
  }
}
