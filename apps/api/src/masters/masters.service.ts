import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MasterItem, MasterType, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { pageArgs } from '../common/pagination';
import { requireTenantId } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants';
import { parseCsv, toCsv } from './csv';
import { MasterField, masterFieldsSchema, validateAttributes } from './fields';
import type { ItemDto, ItemQuery, MasterTypeDto, UpdateItemDto, UpdateMasterTypeDto } from './masters.dto';

const CODE = /^[A-Za-z0-9][A-Za-z0-9._\-/]{0,59}$/;
const fieldsOf = (t: MasterType) => t.fields as unknown as MasterField[];

export interface ImportResult {
  created: number;
  updated: number;
  errors: { row: number; message: string }[];
  dryRun: boolean;
}

/** Generic master data: one engine for every kind of reference data, driven by each type's field definitions. */
@Injectable()
export class MastersService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly tenants: TenantsService) {}

  // ------------------------------------------------------------ types

  async listTypes() {
    const [types, counts] = await Promise.all([
      this.prisma.masterType.findMany({ orderBy: [{ isSystem: 'desc' }, { name: 'asc' }] }),
      this.prisma.masterItem.groupBy({ by: ['typeKey'], _count: true }),
    ]);
    return types.map((t) => ({ ...t, itemCount: counts.find((c) => c.typeKey === t.key)?._count ?? 0 }));
  }

  async getType(key: string): Promise<MasterType> {
    const t = await this.prisma.masterType.findFirst({ where: { key } });
    if (!t) throw new NotFoundException(`Master type "${key}" not found`);
    return t;
  }

  private async checkFields(fields: unknown, selfKey: string): Promise<MasterField[]> {
    const parsed = masterFieldsSchema.safeParse(fields);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => i.message).join('. '));
    for (const f of parsed.data) {
      if (f.type === 'reference' && f.refType !== selfKey && !(await this.prisma.masterType.findFirst({ where: { key: f.refType } }))) {
        throw new BadRequestException(`${f.label}: master type "${f.refType}" does not exist`);
      }
    }
    return parsed.data as MasterField[];
  }

  async createType(dto: MasterTypeDto) {
    const fields = await this.checkFields(dto.fields ?? [], dto.key);
    if (await this.prisma.masterType.findFirst({ where: { key: dto.key } })) throw new ConflictException('A master type with this key already exists');
    const t = await this.prisma.masterType.create({
      data: { tenantId: requireTenantId(), key: dto.key, name: dto.name, nameAr: dto.nameAr || null, description: dto.description || null, section: dto.section ?? 'OTHER', fields: fields as unknown as Prisma.InputJsonValue },
    });
    await this.audit.record({ action: 'master_type.created', entityType: 'MasterType', entityId: t.id, summary: `Created master type ${t.name}`, after: dto });
    return t;
  }

  async updateType(key: string, dto: UpdateMasterTypeDto) {
    const before = await this.getType(key);
    if (before.isSystem && dto.fields) throw new BadRequestException('The fields of a built-in master type cannot be changed');
    const fields = dto.fields ? await this.checkFields(dto.fields, key) : undefined;
    const t = await this.prisma.masterType.update({
      where: { id: before.id },
      data: {
        name: dto.name, nameAr: dto.nameAr === undefined ? undefined : dto.nameAr || null, description: dto.description === undefined ? undefined : dto.description || null,
        section: before.isSystem ? undefined : dto.section,
        fields: fields as unknown as Prisma.InputJsonValue | undefined,
      },
    });
    await this.audit.record({ action: 'master_type.updated', entityType: 'MasterType', entityId: t.id, summary: `Updated master type ${t.name}`, before, after: t });
    return t;
  }

  async deleteType(key: string) {
    const t = await this.getType(key);
    if (t.isSystem) throw new BadRequestException('Built-in master types cannot be deleted');
    if (await this.prisma.masterItem.count({ where: { typeKey: key } })) throw new BadRequestException('Delete or move the items of this type first');
    const referencing = (await this.prisma.masterType.findMany()).filter((o) => fieldsOf(o).some((f) => f.refType === key));
    if (referencing.length) throw new BadRequestException(`Used by: ${referencing.map((r) => r.name).join(', ')}`);
    await this.prisma.masterType.delete({ where: { id: t.id } });
    await this.audit.record({ action: 'master_type.deleted', entityType: 'MasterType', entityId: t.id, summary: `Deleted master type ${t.name}`, before: t });
  }

  // ------------------------------------------------------------ items

  async list(typeKey: string, q: ItemQuery) {
    const type = await this.getType(typeKey);
    const where: Prisma.MasterItemWhereInput = {
      typeKey,
      active: q.active === undefined ? undefined : q.active,
      OR: q.search
        ? [{ code: { contains: q.search, mode: 'insensitive' } }, { name: { contains: q.search, mode: 'insensitive' } }, { nameAr: { contains: q.search } }]
        : undefined,
    };
    if (q.filterField && q.filterValue !== undefined && fieldsOf(type).some((f) => f.key === q.filterField)) {
      where.attributes = { path: [q.filterField], equals: q.filterValue };
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.masterItem.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }], ...pageArgs(q) }),
      this.prisma.masterItem.count({ where }),
    ]);
    return { items: await this.withLabels(type, rows), total, page: q.page, pageSize: q.pageSize };
  }

  /** Adds `labels` with the display name of every referenced item, for lists. */
  private async withLabels(type: MasterType, rows: MasterItem[]) {
    const refFields = fieldsOf(type).filter((f) => f.type === 'reference');
    const ids = new Set<string>();
    for (const r of rows) for (const f of refFields) {
      const v = (r.attributes as Record<string, unknown>)[f.key];
      if (typeof v === 'string') ids.add(v);
    }
    const refs = ids.size ? await this.prisma.masterItem.findMany({ where: { id: { in: [...ids] } }, select: { id: true, code: true, name: true } }) : [];
    const byId = new Map(refs.map((r) => [r.id, r]));
    return rows.map((r) => {
      const labels: Record<string, string> = {};
      for (const f of refFields) {
        const ref = byId.get((r.attributes as Record<string, string>)[f.key]);
        if (ref) labels[f.key] = ref.name;
      }
      return { ...r, labels };
    });
  }

  /** Small list for pickers: active items of a type matching a search. */
  async options(typeKey: string, search?: string, ids?: string[]) {
    await this.getType(typeKey);
    return this.prisma.masterItem.findMany({
      where: {
        typeKey,
        ...(ids?.length ? { id: { in: ids } } : { active: true }),
        OR: search ? [{ code: { contains: search, mode: 'insensitive' } }, { name: { contains: search, mode: 'insensitive' } }, { nameAr: { contains: search } }] : undefined,
      },
      select: { id: true, code: true, name: true, nameAr: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      take: ids?.length ? ids.length : 50,
    });
  }

  async get(typeKey: string, id: string) {
    const type = await this.getType(typeKey);
    const item = await this.prisma.masterItem.findFirst({ where: { id, typeKey } });
    if (!item) throw new NotFoundException('Item not found');
    return (await this.withLabels(type, [item]))[0];
  }

  private async checkAttributes(type: MasterType, input: Record<string, unknown>) {
    const fields = fieldsOf(type);
    const { value, errors } = validateAttributes(fields, input);
    for (const f of fields.filter((x) => x.type === 'reference' && value[x.key])) {
      const ok = await this.prisma.masterItem.count({ where: { id: String(value[f.key]), typeKey: f.refType } });
      if (!ok) errors.push(`${f.label}: the selected item no longer exists`);
    }
    if (type.key === 'holiday' && value.endDate && String(value.endDate) < String(value.date)) errors.push('The last day must be on or after the date');
    if (errors.length) throw new BadRequestException(errors.join('. '));
    return value;
  }

  private afterChange(typeKey: string) {
    if (typeKey === 'holiday') this.tenants.invalidateCalendar();
  }

  async create(typeKey: string, dto: ItemDto) {
    const type = await this.getType(typeKey);
    if (!CODE.test(dto.code)) throw new BadRequestException('Codes use letters, digits, dot, dash, slash or underscore (max 60)');
    const attributes = await this.checkAttributes(type, dto.attributes ?? {});
    const item = await this.prisma.masterItem.create({
      data: {
        tenantId: requireTenantId(), typeKey, code: dto.code, name: dto.name, nameAr: dto.nameAr || null,
        attributes: attributes as Prisma.InputJsonValue, active: dto.active ?? true, sortOrder: dto.sortOrder ?? 0,
      },
    });
    await this.audit.record({ action: 'master.created', entityType: `Master:${typeKey}`, entityId: item.id, summary: `Added ${type.name}: ${item.code} ${item.name}`, after: item });
    this.afterChange(typeKey);
    return this.get(typeKey, item.id);
  }

  async update(typeKey: string, id: string, dto: UpdateItemDto) {
    const type = await this.getType(typeKey);
    const before = await this.prisma.masterItem.findFirst({ where: { id, typeKey } });
    if (!before) throw new NotFoundException('Item not found');
    if (dto.code !== undefined && !CODE.test(dto.code)) throw new BadRequestException('Codes use letters, digits, dot, dash, slash or underscore (max 60)');
    const attributes = dto.attributes ? await this.checkAttributes(type, dto.attributes) : undefined;
    const item = await this.prisma.masterItem.update({
      where: { id },
      data: {
        code: dto.code, name: dto.name, nameAr: dto.nameAr === undefined ? undefined : dto.nameAr || null, active: dto.active, sortOrder: dto.sortOrder,
        attributes: attributes as Prisma.InputJsonValue | undefined,
      },
    });
    await this.audit.record({ action: 'master.updated', entityType: `Master:${typeKey}`, entityId: id, summary: `Updated ${type.name}: ${item.code} ${item.name}`, before, after: item });
    this.afterChange(typeKey);
    return this.get(typeKey, id);
  }

  /** Hard delete, only while nothing points at the item. Retire (active = false) otherwise. */
  async remove(typeKey: string, id: string) {
    const type = await this.getType(typeKey);
    const item = await this.prisma.masterItem.findFirst({ where: { id, typeKey } });
    if (!item) throw new NotFoundException('Item not found');
    for (const other of await this.prisma.masterType.findMany()) {
      for (const f of fieldsOf(other).filter((x) => x.type === 'reference' && x.refType === typeKey)) {
        const n = await this.prisma.masterItem.count({ where: { typeKey: other.key, attributes: { path: [f.key], equals: id } } });
        if (n) throw new BadRequestException(`${n} ${other.name.toLowerCase()} use this item. Mark it inactive instead.`);
      }
    }
    await this.prisma.masterItem.delete({ where: { id } });
    await this.audit.record({ action: 'master.deleted', entityType: `Master:${typeKey}`, entityId: id, summary: `Deleted ${type.name}: ${item.code} ${item.name}`, before: item });
    this.afterChange(typeKey);
  }

  // ------------------------------------------------------------ CSV

  private headers(type: MasterType) {
    return ['code', 'name', 'nameAr', 'active', 'sortOrder', ...fieldsOf(type).map((f) => f.key)];
  }

  /** CSV of every item. Reference columns hold the referenced item's code, so the file can be edited and re-imported. */
  async exportCsv(typeKey: string) {
    const type = await this.getType(typeKey);
    const fields = fieldsOf(type);
    const items = await this.prisma.masterItem.findMany({ where: { typeKey }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] });
    const refIds = new Set<string>();
    for (const i of items) for (const f of fields) if (f.type === 'reference') {
      const v = (i.attributes as Record<string, unknown>)[f.key];
      if (typeof v === 'string') refIds.add(v);
    }
    const refs = refIds.size ? await this.prisma.masterItem.findMany({ where: { id: { in: [...refIds] } }, select: { id: true, code: true } }) : [];
    const codeOf = new Map(refs.map((r) => [r.id, r.code]));
    const rows: unknown[][] = [this.headers(type)];
    for (const i of items) {
      const a = i.attributes as Record<string, unknown>;
      rows.push([i.code, i.name, i.nameAr ?? '', i.active ? 'yes' : 'no', i.sortOrder, ...fields.map((f) => (f.type === 'reference' ? codeOf.get(String(a[f.key])) ?? '' : f.type === 'boolean' && a[f.key] !== undefined ? (a[f.key] ? 'yes' : 'no') : a[f.key] ?? ''))]);
    }
    return { filename: `${typeKey}-${new Date().toISOString().slice(0, 10)}.csv`, csv: toCsv(rows) };
  }

  template(typeKey: string) {
    return this.getType(typeKey).then((t) => ({ filename: `${typeKey}-template.csv`, csv: toCsv([this.headers(t)]) }));
  }

  /**
   * Adds or updates items from CSV, matched on code. Reference columns take the referenced item's code.
   * With dryRun nothing is written. Any row error stops the whole import, so files load all or nothing.
   */
  async importCsv(typeKey: string, csv: string, dryRun: boolean): Promise<ImportResult> {
    const type = await this.getType(typeKey);
    const fields = fieldsOf(type);
    const rows = parseCsv(csv);
    if (rows.length < 2) throw new BadRequestException('The file has no data rows');
    if (rows.length > 10_001) throw new BadRequestException('Import at most 10,000 rows at a time');
    const header = rows[0].map((h) => h.trim());
    for (const required of ['code', 'name']) if (!header.includes(required)) throw new BadRequestException(`Missing column "${required}"`);
    const unknown = header.filter((h) => h && !this.headers(type).includes(h));
    if (unknown.length) throw new BadRequestException(`Unknown column(s): ${unknown.join(', ')}`);

    // Resolve reference codes in bulk.
    const refMaps = new Map<string, Map<string, string>>();
    for (const f of fields.filter((x) => x.type === 'reference')) {
      const items = await this.prisma.masterItem.findMany({ where: { typeKey: f.refType }, select: { id: true, code: true } });
      refMaps.set(f.key, new Map(items.map((i) => [i.code.toLowerCase(), i.id])));
    }
    const existing = new Map((await this.prisma.masterItem.findMany({ where: { typeKey }, select: { id: true, code: true } })).map((i) => [i.code, i.id]));

    const errors: ImportResult['errors'] = [];
    const seen = new Set<string>();
    const ops: { id?: string; data: Prisma.MasterItemUncheckedCreateInput }[] = [];
    rows.slice(1).forEach((cells, idx) => {
      const rowNo = idx + 2;
      const get = (k: string) => (header.indexOf(k) >= 0 ? (cells[header.indexOf(k)] ?? '').trim() : undefined);
      const code = get('code') ?? '';
      const name = get('name') ?? '';
      const problems: string[] = [];
      if (!CODE.test(code)) problems.push('invalid code');
      if (!name) problems.push('name is required');
      if (seen.has(code)) problems.push('code appears twice in the file');
      seen.add(code);
      const input: Record<string, unknown> = {};
      for (const f of fields) {
        const raw = get(f.key);
        if (raw === undefined || raw === '') continue;
        if (f.type === 'reference') {
          const id = refMaps.get(f.key)?.get(raw.toLowerCase());
          if (!id) problems.push(`${f.label}: no ${f.refType} with code "${raw}"`);
          else input[f.key] = id;
        } else input[f.key] = raw;
      }
      const { value, errors: fieldErrors } = validateAttributes(fields, input);
      problems.push(...fieldErrors);
      const activeRaw = get('active');
      const sortRaw = get('sortOrder');
      if (sortRaw && !/^-?\d+$/.test(sortRaw)) problems.push('sortOrder must be a whole number');
      if (problems.length) return void errors.push({ row: rowNo, message: problems.join('; ') });
      ops.push({
        id: existing.get(code),
        data: {
          tenantId: requireTenantId(), typeKey, code, name, nameAr: get('nameAr') || null,
          active: activeRaw ? !['no', 'false', '0', 'n'].includes(activeRaw.toLowerCase()) : true,
          sortOrder: sortRaw ? Number(sortRaw) : 0, attributes: value as Prisma.InputJsonValue,
        },
      });
    });

    const result: ImportResult = { created: ops.filter((o) => !o.id).length, updated: ops.filter((o) => o.id).length, errors: errors.slice(0, 200), dryRun };
    if (dryRun || errors.length) return { ...result, dryRun: dryRun || errors.length > 0 };

    await this.prisma.$transaction(
      ops.map((o) => (o.id ? this.prisma.masterItem.update({ where: { id: o.id }, data: o.data }) : this.prisma.masterItem.create({ data: o.data }))),
    );
    await this.audit.record({ action: 'master.imported', entityType: `Master:${typeKey}`, summary: `Imported ${type.name}: ${result.created} added, ${result.updated} updated` });
    this.afterChange(typeKey);
    return result;
  }
}
