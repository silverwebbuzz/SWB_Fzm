import { Injectable } from '@nestjs/common';
import { PlatformPrisma, PrismaService } from '../prisma/prisma.service';
import { requireTenantId } from '../common/request-context';
import { TenantsService } from '../tenants/tenants';
import { allFields, FormSchema, withChecklist } from '../forms/schema';
import { ProcessDefinition } from '../processes/definition';
import type { TemplateContext } from '../templates/render';
import { stageOf } from './engine';

/** Builds the {{ variables }} a template sees for a request: display values for form answers, raw values under `raw`. */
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
    return {
      tenant: { name: tenant.name, nameAr: tenant.nameAr ?? tenant.name },
      request: { number: req.number, status: req.status, submittedAt: req.submittedAt?.toISOString() ?? '', link: `${TenantsService.originOf(tenant)}/requests/${req.id}` },
      service: { name: req.service.name, nameAr: req.service.nameAr ?? req.service.name },
      stage: { name: stage?.name ?? '', customerLabel: stage?.customerLabel ?? stage?.name ?? '' },
      applicant: { name: req.applicantName, email: req.applicantEmail ?? '' },
      today: new Date().toISOString().slice(0, 10),
      data,
      raw,
      ...extra,
    };
  }
}
