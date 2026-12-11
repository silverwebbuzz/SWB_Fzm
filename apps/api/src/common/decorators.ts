import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermissionCode } from '../auth/permissions';

export const IS_PUBLIC_KEY = 'isPublic';
/** Skip the session check (login, callback, health). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const CUSTOMER_KEY = 'customerRoute';
/** The route is for signed-in customers (portal session) instead of staff. */
export const CustomerRoute = () => SetMetadata(CUSTOMER_KEY, true);

export const PERMISSIONS_KEY = 'permissions';
/** The signed-in staff user must hold every listed permission. */
export const RequirePermissions = (...permissions: PermissionCode[]) => SetMetadata(PERMISSIONS_KEY, permissions);

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  locale: string;
  availability: string;
  avatarFileId: string | null;
  roles: { id: string; code: string; name: string }[];
  permissions: string[];
  isSuperAdmin: boolean;
  sessionId: string;
  tenantId: string;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

/** A signed-in customer on the portal. */
export interface AuthCustomer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  locale: string;
  sessionId: string;
  tenantId: string;
}

export const CurrentCustomer = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthCustomer => {
  return ctx.switchToHttp().getRequest().customer;
});
