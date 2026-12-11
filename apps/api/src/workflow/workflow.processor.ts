import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { randomBytes } from 'node:crypto';
import { runForTenant } from '../common/request-context';
import { FilesService } from '../files/files';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformPrisma, PrismaService } from '../prisma/prisma.service';
import { TemplatesService } from '../templates/templates';
import { TenantsService } from '../tenants/tenants';
import { RequestContextBuilder } from './context';
import { WORKFLOW_QUEUE, WorkflowEngine, WorkflowJob } from './engine';

const SWEEP_EVERY_MS = 5 * 60 * 1000;

/** 10 characters without look-alikes (no 0/O, 1/I/L), about 50 bits: unguessable, easy to type from paper. */
export function verificationCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return [...randomBytes(10)].map((b) => alphabet[b % alphabet.length]).join('');
}

/**
 * Side effects of stage changes (documents, emails, WhatsApp) and the periodic sweep that
 * retries auto-assignment and flags SLA breaches. Each job runs scoped to its tenant.
 */
@Processor(WORKFLOW_QUEUE)
export class WorkflowProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly log = new Logger(WorkflowProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platform: PlatformPrisma,
    private readonly engine: WorkflowEngine,
    private readonly templates: TemplatesService,
    private readonly files: FilesService,
    private readonly notifications: NotificationsService,
    private readonly contexts: RequestContextBuilder,
    private readonly tenants: TenantsService,
    @InjectQueue(WORKFLOW_QUEUE) private readonly queue: Queue<WorkflowJob>,
  ) {
    super();
  }

  async onApplicationBootstrap() {
    await this.queue.upsertJobScheduler('sweep', { every: SWEEP_EVERY_MS }, { name: 'sweep', data: { kind: 'sweep' } });
  }

  async process(job: Job<WorkflowJob>) {
    const d = job.data;
    if (d.kind === 'sweep') {
      const tenants = await this.platform.tenant.findMany({ where: { status: 'ACTIVE' }, select: { id: true, code: true } });
      for (const t of tenants) {
        const r = await runForTenant(t.id, () => this.engine.sweep());
        if (r.assigned || r.breached) this.log.log(`Sweep ${t.code}: ${r.assigned} assigned, ${r.breached} breached`);
      }
      return;
    }
    await runForTenant(d.tenantId, () => this.sideEffect(d));
  }

  private event(requestId: string, tenantId: string, type: string, summary: string, isPublic = false, data?: object) {
    return this.prisma.requestEvent.create({ data: { tenantId, requestId, type, summary, actorName: 'System', public: isPublic, data: data as object | undefined } });
  }

  private async sideEffect(d: Exclude<WorkflowJob, { kind: 'sweep' }>) {
    const tpl = await this.templates.findByCode(d.templateCode);
    if (!tpl || !tpl.active) {
      await this.event(d.requestId, d.tenantId, 'template_skipped', `Template "${d.templateCode}" is missing or inactive; nothing was ${d.kind === 'document' ? 'generated' : 'sent'}`);
      return;
    }
    // Documents carry a QR code linking to the public verification page.
    let verify: { code: string; url: string } | undefined;
    if (d.kind === 'document') {
      const tenant = await this.platform.tenant.findUniqueOrThrow({ where: { id: d.tenantId } });
      const code = verificationCode();
      verify = { code, url: `${TenantsService.portalUrlOf(tenant)}/verify/${code}` };
    }
    const ctx = await this.contexts.build(d.requestId, d.kind === 'email' && d.comment ? { task: { comment: d.comment } } : verify ? { document: { code: verify.code, verifyUrl: verify.url } } : {});
    const out = this.templates.renderTemplate(tpl, ctx, d.kind === 'document' ? await this.tenants.branding() : {});
    const req = await this.prisma.request.findUniqueOrThrow({ where: { id: d.requestId }, select: { number: true, applicantEmail: true } });

    if (d.kind === 'document') {
      const pdf = await this.templates.toPdf(out.html!);
      const name = `${req.number} ${tpl.name}.${pdf ? 'pdf' : 'html'}`;
      const file = await this.files.storeBuffer({ buffer: pdf ?? Buffer.from(out.html!, 'utf8'), name, mimeType: pdf ? 'application/pdf' : 'text/html', requestId: d.requestId });
      await this.prisma.generatedDocument.create({
        data: { tenantId: d.tenantId, requestId: d.requestId, templateCode: tpl.code, templateVersion: tpl.version, name: tpl.name, fileId: file.id, stageKey: d.stageKey, verifyCode: verify!.code, sha256: file.sha256 },
      });
      await this.event(d.requestId, d.tenantId, 'document_generated', `Generated "${tpl.name}" (template v${tpl.version})${out.missing.length ? `; empty variables: ${out.missing.join(', ')}` : ''}`, true, { fileId: file.id });
      return;
    }

    if (d.kind === 'email') {
      if (!req.applicantEmail) {
        await this.event(d.requestId, d.tenantId, 'email_skipped', `Email "${tpl.name}" not sent: the request has no applicant email`);
        return;
      }
      await this.notifications.sendMail({ to: req.applicantEmail, subject: out.subject ?? tpl.name, text: out.body, html: out.html });
      await this.event(d.requestId, d.tenantId, 'email_sent', `Emailed "${out.subject}" to ${req.applicantEmail}`, true);
      return;
    }

    // WhatsApp sending arrives with the integration hub (Phase 7); keep the rendered text on the log.
    await this.event(d.requestId, d.tenantId, 'whatsapp_prepared', `WhatsApp "${tpl.name}" prepared (not sent: WhatsApp integration comes in Phase 7)`, false, { text: out.body });
  }
}
