import { scopeArgs, TenantContextError } from './tenant-extension';

const T = '11111111-1111-4111-8111-111111111111';

describe('tenant scoping', () => {
  it('adds the tenant to reads, updates and deletes', () => {
    expect(scopeArgs('Role', 'findMany', { where: { group: 'x' } }, T)).toEqual({ where: { group: 'x', tenantId: T } });
    expect(scopeArgs('Role', 'findUnique', { where: { id: 'a' } }, T)).toEqual({ where: { id: 'a', tenantId: T } });
    expect(scopeArgs('Task', 'updateMany', { where: {}, data: { status: 'OPEN' } }, T)).toEqual({ where: { tenantId: T }, data: { status: 'OPEN' } });
    expect(scopeArgs('Task', 'count', {}, T)).toEqual({ where: { tenantId: T } });
  });

  it('stamps the tenant on creates and upserts, overriding a different value', () => {
    expect(scopeArgs('Role', 'create', { data: { code: 'a', tenantId: 'other' } }, T)).toEqual({ data: { code: 'a', tenantId: T } });
    expect(scopeArgs('MasterItem', 'createMany', { data: [{ code: 'a' }, { code: 'b' }] }, T)).toEqual({ data: [{ code: 'a', tenantId: T }, { code: 'b', tenantId: T }] });
    const up = scopeArgs('Role', 'upsert', { where: { id: 'x' }, create: { code: 'a' }, update: {} }, T);
    expect(up.where).toEqual({ id: 'x', tenantId: T });
    expect(up.create).toEqual({ code: 'a', tenantId: T });
  });

  it('refuses tenant models without a tenant and ignores platform models', () => {
    expect(() => scopeArgs('Request', 'findMany', {}, undefined)).toThrow(TenantContextError);
    expect(scopeArgs('Permission', 'findMany', { where: { code: 'x' } }, undefined)).toEqual({ where: { code: 'x' } });
    expect(scopeArgs('Tenant', 'findFirst', {}, T)).toEqual({});
  });
});
