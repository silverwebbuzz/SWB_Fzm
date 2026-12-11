import { Injectable } from '@nestjs/common';
import QRCode from 'qrcode';
import { PlatformPrisma, PrismaService } from '../prisma/prisma.service';
import { requireTenantId } from '../common/request-context';
import { TenantsService } from '../tenants/tenants';
import { allFields, FormSchema, withChecklist } from '../forms/schema';
import { ProcessDefinition } from '../processes/definition';
import { escapeHtmlText as esc, type TemplateContext } from '../templates/render';
import { stageOf } from './engine';

const ROLE_LABEL: Record<string, string> = { SHAREHOLDER: 'Shareholder', DIRECTOR: 'Director', MANAGER: 'Manager', SECRETARY: 'Secretary', UBO: 'Beneficial owner' };
const OFFICE_LABEL: Record<string, string> = { FLEXI_DESK: 'Flexi desk', SHARED_OFFICE: 'Shared office', PRIVATE_OFFICE: 'Private office' };
const fmtDate = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : '');

/** A verification QR code as an <img> fragment (data URL, so the PDF converter needs no network). */
export async function qrImage(url: string, sizePx = 110): Promise<string> {
  const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: sizePx * 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
  return `<img src="${dataUrl}" alt="Verification QR code" style="width:${sizePx}px;height:${sizePx}px" />`;
}

function table(headers: string[], rows: string[][]): string {
  if (!rows.length) return '<p>—</p>';
  return `<table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/**
 * Builds the {{ variables }} a template sees for a request: display values for form answers, raw values under `raw`,
 * the company (when the request is about one) and `blocks.*` HTML fragments (people tables, QR code).
 */
@Injectable()
export class RequestContextBuilder {
  constructor(private readonly prisma: PrismaService, private readonly platform: PlatformPrisma) {}

  async build(requestId: string, extra: TemplateContext = {}): Promise<TemplateContext> {
    const req = await this.prisma.request.findUniqueOrThrow({ where: { id: requestId }, include: { service: true, formVersion: true, processVersion: true } });
    const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: requireTenantId() } });
    const schema = withChecklist(req.formVersion?.schema as unknown as FormSchema, req.checklist);
    const raw = req.data as Record<string, unknown>;
    const data: Record<string, unknown> = {};

    const masterIds = allFields(schema).filter((f) => f.type === 'master').flatMap((f) => (Array.isArray(raw[f.key]) ? (raw[f.key] as string[]) : raw[f.key] ? [raw[f.key] as string] : []));
    const fileIds = allFields(schema).filter((f) => f.type === 'file' && typeof raw[f.key] === 'string').map((f) => raw[f.key] as string);
    const [items, files] = await Promise.all([
      masterIds.length ? this.prisma.masterItem.findMany({ where: { id: { in: masterIds } }, select: { id: true, name: true } }) : [],
      fileIds.length ? this.prisma.fileObject.findMany({ where: { id: { in: fileIds } }, select: { id: true, originalName: true } }) : [],
    ]);
    const label = (opts: { value: string; label: string }[] | undefined, v: unknown) => opts?.find((o) => o.value === String(v))?.label ?? v;

    for (const f of allFields(schema)) {
      const v = raw[f.key];
      if (v === undefined) continue;
      switch (f.type) {
        case 'select': case 'radio': data[f.key] = label(f.options, v); break;
        case 'multiselect': data[f.key] = (v as string[]).map((x) => label(f.options, x)); break;
        case 'master': data[f.key] = (Array.isArray(v) ? v : [v]).map((id) => items.find((i) => i.id === id)?.name ?? id).join(', '); break;
        case 'checkbox': data[f.key] = v ? 'Yes' : 'No'; break;
        case 'file': data[f.key] = files.find((x) => x.id === v)?.originalName ?? ''; break;
        default: data[f.key] = v;
      }
    }
    const stage = stageOf(req.processVersion.definition as unknown as ProcessDefinition, req.stageKey);
    const company = req.companyId ? await this.company(req.companyId) : null;
    const portal = TenantsService.portalUrlOf(tenant);
    const document = extra.document as { verifyUrl?: string } | undefined;
    return {
      tenant: { name: tenant.name, nameAr: tenant.nameAr ?? tenant.name },
      request: { number: req.number, status: req.status, submittedAt: req.submittedAt?.toISOString() ?? '', link: `${TenantsService.originOf(tenant)}/requests/${req.id}`, portalLink: `${portal}/requests/${req.id}` },
      service: { name: req.service.name, nameAr: req.service.nameAr ?? req.service.name },
      stage: { name: stage?.name ?? '', customerLabel: stage?.customerLabel ?? stage?.name ?? '' },
      applicant: { name: req.applicantName, email: req.applicantEmail ?? '' },
      today: new Date().toISOString().slice(0, 10),
      data,
      raw,
      ...(company ? { company: company.vars } : {}),
      ...extra,
      blocks: { ...(company?.blocks ?? {}), ...(document?.verifyUrl ? { qr: await qrImage(document.verifyUrl) } : {}), ...((extra.blocks as object) ?? {}) },
    };
  }

  /** Company variables and HTML blocks for licence, certificate, MoA, share register and lease templates. */
  private async company(id: string) {
    const c = await this.prisma.company.findUnique({ where: { id }, include: { people: { orderBy: { sortOrder: 'asc' } }, activities: true } });
    if (!c) return null;
    const ids = [c.legalFormId, c.packageId, ...c.activities.map((a) => a.activityId), ...c.people.map((p) => p.countryId)].filter((x): x is string => !!x);
    const items = await this.prisma.masterItem.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, code: true } });
    const name = (id?: string | null) => items.find((i) => i.id === id)?.name ?? '';
    const personName = (p: (typeof c.people)[number]) => (p.kind === 'CORPORATE' ? p.corporateName ?? '' : `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim());
    const shareholders = c.people.filter((p) => p.roles.includes('SHAREHOLDER'));
    const shareValue = c.shareCapital && c.shareCount ? c.shareCapital / c.shareCount : 0;
    const sharesOf = (pct: number) => (c.shareCount ? Math.round((c.shareCount * pct) / 100) : 0);
    const acts = [...c.activities].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    const manager = c.people.find((p) => p.roles.includes('MANAGER'));
    const details = c.details as { business?: { description?: string } };

    const vars = {
      name: c.name, nameAr: c.nameAr ?? '', licenceNumber: c.licenceNumber ?? '', licenceType: c.licenceType ?? '', legalForm: name(c.legalFormId), package: name(c.packageId),
      status: c.status, formationType: c.formationType, issueDate: fmtDate(c.issueDate), expiryDate: fmtDate(c.expiryDate),
      shareCapital: c.shareCapital ?? '', shareCount: c.shareCount ?? '', shareValue: shareValue || '', visaQuota: c.visaQuota,
      officeType: OFFICE_LABEL[c.officeType ?? ''] ?? '', email: c.email ?? '', phone: c.phone ?? '', address: c.address ?? '',
      activities: acts.map((a) => name(a.activityId)).join(', '), primaryActivity: name(acts.find((a) => a.isPrimary)?.activityId),
      manager: manager ? personName(manager) : '', directors: c.people.filter((p) => p.roles.includes('DIRECTOR')).map(personName).join(', '),
      shareholders: shareholders.map(personName).join(', '), natureOfBusiness: details.business?.description ?? '',
    };
    const blocks = {
      activities: table(['Code', 'Activity'], acts.map((a) => [items.find((i) => i.id === a.activityId)?.code ?? '', `${name(a.activityId)}${a.isPrimary ? ' (main)' : ''}`])),
      shareholders: table(['Shareholder', 'Type', 'Nationality / country', 'Shares', '%'], shareholders.map((p) => [personName(p), p.kind === 'CORPORATE' ? 'Company' : 'Individual', name(p.countryId), String(sharesOf(Number(p.sharePercent ?? 0))), `${Number(p.sharePercent ?? 0)}%`])),
      officers: table(['Name', 'Role', 'Nationality'], c.people.filter((p) => p.roles.some((r) => ['DIRECTOR', 'MANAGER', 'SECRETARY'].includes(r))).map((p) => [personName(p), p.roles.filter((r) => r !== 'SHAREHOLDER' && r !== 'UBO').map((r) => ROLE_LABEL[r]).join(', '), name(p.countryId)])),
      ubos: table(['Beneficial owner', 'Nationality', 'Through'], c.people.filter((p) => p.roles.includes('UBO')).map((p) => {
        const through = (p.details as { throughKey?: string }).throughKey;
        const via = through ? c.people.find((x) => (x.details as { key?: string }).key === through) : null;
        return [personName(p), name(p.countryId), via ? personName(via) : 'Directly'];
      })),
    };
    return { vars, blocks };
  }
}
