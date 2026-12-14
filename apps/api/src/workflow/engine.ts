import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, Request, Task } from '@prisma/client';
import { Queue } from 'bullmq';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators';
import { requireTenantId } from '../common/request-context';
import { acceptsMime, allFields, ChecklistItem, checklistKey, FileAccept, FormSchema, validateSubmission, withChecklist } from '../forms/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService, TenantTx } from '../prisma/prisma.service';
import { ProcessDefinition, Stage, StageAction, TaskTemplate } from '../processes/definition';
import { addWorkingHours, localDate, workingMinutesBetween } from '../tenants/calendar';
import { RulesService } from '../tenants/rules';
import { TenantsService } from '../tenants/tenants';
import { WorkflowHooks } from './hooks';

export const WORKFLOW_QUEUE = 'workflow';

export type WorkflowJob =
  | { kind: 'document'; tenantId: string; requestId: string; templateCode: string; stageKey: string }
  | { kind: 'email'; tenantId: string; requestId: string; templateCode: string; stageKey: string; comment?: string }
  | { kind: 'whatsapp'; tenantId: string; requestId: string; templateCode: string; stageKey: string }
  | { kind: 'sweep' };

type Tx = TenantTx;
export type Actor = { id: string; name: string } | null;

/** Who starts or answers a request: staff (test runs, on a customer's behalf) or a customer on the portal. */
export interface Requester {
  kind: 'STAFF' | 'CUSTOMER';
  id: string;
  name: string;
  email?: string;
  /** Staff who manage services may test-run inactive services. */
  canUseInactive?: boolean;
}

/** Module-managed request data (FORMATION ...): validated by its module, not by a form. */
export interface PreparedRequest {
  serviceId: string;
  source: string;
  data: Record<string, unknown>;
  applicantName: string;
  applicantEmail?: string | null;
  customerId?: string | null;
  companyId?: string | null;
}

export const actorName = (u: AuthUser) => `${u.firstName} ${u.lastName}`;
export const staffRequester = (u: AuthUser): Requester => ({ kind: 'STAFF', id: u.id, name: actorName(u), email: u.email, canUseInactive: u.permissions.includes('services.manage') });

/** Work to do once the transaction that moved a request has committed. */
interface AfterCommit {
  assign: string[];
  jobs: WorkflowJob[];
  notify: { userId: string; title: string; body: string; link: string }[];
  callbacks: (() => Promise<void>)[];
}
const newAfter = (): AfterCommit => ({ assign: [], jobs: [], notify: [], callbacks: [] });

const OPENISH = ['OPEN', 'ON_HOLD'] as const;
const SYSTEM: Actor = null;

export function stageOf(def: ProcessDefinition, key: string | null | undefined): Stage | undefined {
  return def.stages.find((s) => s.key === key);
}

type LoadedRequest = Request & { processVersion: { definition: Prisma.JsonValue } };

/**
 * The process engine (M03). Moves requests through the stages of their pinned process version,
 * creates and assigns tasks, keeps SLA timers, runs system steps (hooks) and writes the request activity log.
 */
@Injectable()
export class WorkflowEngine {
  private readonly log = new Logger(WorkflowEngine.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly hooks: WorkflowHooks,
    private readonly rules: RulesService,
    @InjectQueue(WORKFLOW_QUEUE) private readonly queue: Queue<WorkflowJob>,
  ) {}

  // ------------------------------------------------------------ helpers

  private async nextNumber(tx: Tx): Promise<string> {
    const year = new Date().getUTCFullYear();
    const rows = await tx.$queryRaw<{ value: number }[]>`
      INSERT INTO "Counter" ("tenantId", "key", "value") VALUES (${requireTenantId()}::uuid, ${`request:${year}`}, 1)
      ON CONFLICT ("tenantId", "key") DO UPDATE SET "value" = "Counter"."value" + 1
      RETURNING "value"`;
    return `REQ-${year}-${String(rows[0].value).padStart(6, '0')}`;
  }

  /** Locks the request row for the rest of the transaction so concurrent task actions apply one at a time. */
  private async lock(tx: Tx, requestId: string) {
    await tx.$queryRaw`SELECT "id" FROM "Request" WHERE "id" = ${requestId}::uuid AND "tenantId" = ${requireTenantId()}::uuid FOR UPDATE`;
    const req = await tx.request.findUnique({ where: { id: requestId }, include: { processVersion: true, formVersion: true, service: true } });
    if (!req) throw new NotFoundException('Request not found');
    return req;
  }

  private event(tx: Tx, requestId: string, e: { type: string; summary: string; actor: Actor; public?: boolean; data?: unknown }) {
    return tx.requestEvent.create({
      data: {
        tenantId: requireTenantId(), requestId, type: e.type, summary: e.summary.slice(0, 500), actorId: e.actor?.id, actorName: e.actor?.name ?? 'System',
        public: e.public ?? false, data: e.data === undefined ? undefined : (JSON.parse(JSON.stringify(e.data)) as Prisma.InputJsonValue),
      },
    });
  }

  private async today() {
    const cal = await this.tenants.calendar();
    return localDate(new Date(), cal.timezone);
  }

  /** Validates values against the form and checks that referenced master items and files exist. */
  private async validateData(schema: FormSchema, data: Record<string, unknown>, draft: boolean, by?: Requester, requestId?: string) {
    const { value, errors } = validateSubmission(schema, data, { draft, today: await this.today() });
    for (const f of allFields(schema)) {
      const v = value[f.key];
      if (v === undefined || errors[f.key]) continue;
      if (f.type === 'master') {
        const ids = Array.isArray(v) ? (v as string[]) : [v as string];
        const found = await this.prisma.masterItem.count({ where: { id: { in: ids }, typeKey: f.masterType } });
        if (found !== ids.length) errors[f.key] = 'Choose from the list';
      }
      if (f.type === 'file') {
        const file = await this.prisma.fileObject.findUnique({ where: { id: v as string } });
        const uploadedByThem = !!file && !file.requestId && !!by && (by.kind === 'STAFF' ? file.uploadedById === by.id : file.customerId === by.id);
        const mine = !!file && ((!!requestId && file.requestId === requestId) || uploadedByThem);
        if (!file || !mine) errors[f.key] = 'Upload the file again';
        else if (!acceptsMime(f.accept, file.mimeType)) errors[f.key] = f.accept === 'PDF' ? 'Upload a PDF' : f.accept === 'IMAGE' ? 'Upload a JPG, PNG or WebP image' : 'Upload a PDF or an image';
      }
    }
    if (Object.keys(errors).length) throw new BadRequestException({ message: 'Some answers need attention', fieldErrors: errors });
    return value;
  }

  private async linkFiles(tx: Tx, schema: FormSchema, data: Record<string, unknown>, requestId: string) {
    const ids = allFields(schema).filter((f) => f.type === 'file').map((f) => data[f.key]).filter((v): v is string => typeof v === 'string');
    if (ids.length) await tx.fileObject.updateMany({ where: { id: { in: ids }, requestId: null }, data: { requestId } });
  }

  private def(req: { processVersion: { definition: Prisma.JsonValue } }) {
    return req.processVersion.definition as unknown as ProcessDefinition;
  }

  private schema(req: { formVersion: { schema: Prisma.JsonValue } | null; checklist?: Prisma.JsonValue }): FormSchema {
    return withChecklist(req.formVersion?.schema as unknown as FormSchema, req.checklist);
  }

  /** The documents of a group, pinned on a new request so later changes to the group do not affect it. */
  private async checklist(documentGroupId: string | null): Promise<ChecklistItem[] | null> {
    if (!documentGroupId) return null;
    const group = await this.prisma.documentGroup.findUnique({ where: { id: documentGroupId } });
    const items = (group?.items ?? []) as { documentTypeId: string; required: boolean; note?: string }[];
    if (!items.length) return null;
    const types = await this.prisma.masterItem.findMany({ where: { typeKey: 'document_type', id: { in: items.map((i) => i.documentTypeId) }, active: true } });
    return items.flatMap((i) => {
      const t = types.find((x) => x.id === i.documentTypeId);
      if (!t) return [];
      const a = t.attributes as { description?: string; fileTypes?: FileAccept; hasExpiry?: boolean };
      return [{
        key: checklistKey(t.code), documentTypeId: t.id, code: t.code, name: t.name, nameAr: t.nameAr ?? undefined, required: i.required,
        help: [i.note, a.description].filter(Boolean).join(' · ') || undefined, accept: a.fileTypes, hasExpiry: a.hasExpiry === true,
      }];
    });
  }

  private async after(a: AfterCommit) {
    for (const id of a.assign) await this.autoAssign(id).catch((e) => this.log.error(`Auto-assign failed for task ${id}: ${(e as Error).message}`));
    for (const job of a.jobs) await this.queue.add(job.kind, job, { attempts: 4, backoff: { type: 'exponential', delay: 10_000 }, removeOnComplete: 500, removeOnFail: 1000 });
    for (const n of a.notify) await this.notifications.notify(n.userId, { type: 'task', title: n.title, body: n.body, link: n.link }).catch(() => undefined);
    for (const fn of a.callbacks) await fn().catch((e) => this.log.error(`After-commit step failed: ${(e as Error).message}`));
  }

  private hookContext(tx: Tx, req: Request, actor: Actor, stageKey: string, a: AfterCommit, extra: { action?: string; comment?: string } = {}) {
    return { tx, request: req, actor, stageKey, ...extra, defer: (fn: () => Promise<void>) => void a.callbacks.push(fn) };
  }

  // ------------------------------------------------------------ stages

  /** Moves a request into a stage: closes it at an END stage, otherwise opens the stage's tasks. Runs the stage's system steps first. */
  private async enterStage(tx: Tx, req: LoadedRequest, stageKey: string, actor: Actor, a: AfterCommit) {
    const def = this.def(req);
    const stage = stageOf(def, stageKey);
    if (!stage) throw new BadRequestException(`The process has no stage "${stageKey}"`);
    const tenantId = requireTenantId();

    if (stage.type === 'END') {
      const status = stage.outcome ?? 'COMPLETED';
      await tx.task.updateMany({ where: { requestId: req.id, status: { in: [...OPENISH] } }, data: { status: 'CANCELLED', completedAt: new Date() } });
      await tx.request.update({ where: { id: req.id }, data: { stageKey, status, closedAt: new Date(), returnedFields: [] } });
      await this.event(tx, req.id, { type: 'closed', summary: `${stage.name} — request ${status.toLowerCase()}`, actor, public: true, data: { stage: stageKey, status } });
      await this.hooks.run(stage.hooks, this.hookContext(tx, req, actor, stageKey, a));
    } else {
      await tx.request.update({ where: { id: req.id }, data: { stageKey, status: 'IN_PROGRESS' } });
      await this.event(tx, req.id, { type: 'stage_entered', summary: `Moved to ${stage.name}`, actor, public: true, data: { stage: stageKey, customerLabel: stage.customerLabel ?? stage.name } });
      await this.hooks.run(stage.hooks, this.hookContext(tx, req, actor, stageKey, a));
      const cal = await this.tenants.calendar();
      const slaShare = req.fastTrack ? (await this.rules.get()).requests.fastTrackSlaPercent / 100 : 1;
      const queues = await tx.queue.findMany({ where: { code: { in: stage.tasks.map((t) => t.queue) } } });
      const created: { task: Task; tpl: TaskTemplate }[] = [];
      for (const t of stage.tasks) {
        const queue = queues.find((q) => q.code === t.queue);
        const task = await tx.task.create({
          data: {
            tenantId, requestId: req.id, stageKey, templateKey: t.key, name: t.name, queueId: queue?.id ?? null,
            autoAssign: t.assignment !== 'MANUAL', slaHours: t.slaHours ? Math.max(1, Math.round(t.slaHours * slaShare)) : null,
            dueAt: t.slaHours ? addWorkingHours(new Date(), t.slaHours * slaShare, cal) : null,
          },
        });
        await this.event(tx, req.id, { type: 'task_created', summary: `Task "${t.name}" opened${queue ? ` in ${queue.name}` : ''}`, actor: null, data: { taskId: task.id } });
        created.push({ task, tpl: t });
        if (task.autoAssign) a.assign.push(task.id);
      }
      this.queueStageJobs(req.id, stage, a);
      for (const c of created) await this.autoComplete(tx, req, stage, c.task.id, c.tpl, a);
      return;
    }
    this.queueStageJobs(req.id, stage, a);
  }

  private queueStageJobs(requestId: string, stage: Stage, a: AfterCommit) {
    const tenantId = requireTenantId();
    for (const code of stage.documents ?? []) a.jobs.push({ kind: 'document', tenantId, requestId, templateCode: code, stageKey: stage.key });
    for (const code of stage.emails ?? []) a.jobs.push({ kind: 'email', tenantId, requestId, templateCode: code, stageKey: stage.key });
    for (const code of stage.whatsapp ?? []) a.jobs.push({ kind: 'whatsapp', tenantId, requestId, templateCode: code, stageKey: stage.key });
  }

  /** Completes a just-opened task when one of its actions has a system step that says it is already done (e.g. invoice paid). */
  private async autoComplete(tx: Tx, req: LoadedRequest, stage: Stage, taskId: string, tpl: TaskTemplate, a: AfterCommit): Promise<boolean> {
    for (const action of tpl.actions) {
      if (action.returnToApplicant) continue;
      for (const key of action.hooks ?? []) {
        const hook = this.hooks.get(key);
        if (!hook?.ready) continue;
        const task = await tx.task.findUnique({ where: { id: taskId } });
        if (!task || task.status !== 'OPEN') return false;
        if (!(await hook.ready(tx, req))) continue;
        await this.applyAction(tx, req, task, stage, action, SYSTEM, `Completed automatically: ${hook.label}`, a);
        return true;
      }
    }
    return false;
  }

  /** Runs the effects of a task action: system steps, email, return to applicant, or completion and stage moves. */
  private async applyAction(tx: Tx, req: LoadedRequest, task: Task, stage: Stage, action: StageAction, actor: Actor, comment: string | undefined, a: AfterCommit): Promise<boolean> {
    await this.hooks.run(action.hooks, this.hookContext(tx, req, actor, task.stageKey, a, { action: action.key, comment }));
    if (action.email) a.jobs.push({ kind: 'email', tenantId: requireTenantId(), requestId: req.id, templateCode: action.email, stageKey: task.stageKey, comment });
    return this.finish(tx, req, task, stage, action, actor, comment, a);
  }

  private async finish(tx: Tx, req: LoadedRequest, task: Task, stage: Stage, action: StageAction, actor: Actor, comment: string | undefined, a: AfterCommit, returned: string[] = []): Promise<boolean> {
    if (action.returnToApplicant) {
      await tx.task.update({ where: { id: task.id }, data: { status: 'ON_HOLD', holdKind: 'APPLICANT', holdReason: null, heldAt: new Date(), outcome: action.key, comment } });
      await tx.request.update({ where: { id: req.id }, data: { status: 'NEED_MORE_INFO', returnedFields: returned } });
      await this.event(tx, req.id, { type: 'returned', summary: `More information requested${comment ? `: ${comment}` : ''}`, actor, public: true, data: { taskId: task.id, fields: returned, comment } });
      return false;
    }
    await tx.task.update({ where: { id: task.id }, data: { status: 'COMPLETED', outcome: action.key, comment, completedById: actor?.id ?? null, completedAt: new Date(), assigneeId: task.assigneeId ?? actor?.id ?? null } });
    await this.event(tx, req.id, { type: 'task_completed', summary: `"${task.name}": ${action.label}${comment ? ` — ${comment}` : ''}`, actor, data: { taskId: task.id, action: action.key, comment } });

    if (action.to) {
      await tx.task.updateMany({ where: { requestId: req.id, status: { in: [...OPENISH] } }, data: { status: 'CANCELLED', completedAt: new Date() } });
      await this.enterStage(tx, req, action.to, actor, a);
      return true;
    }
    const remaining = await tx.task.count({ where: { requestId: req.id, stageKey: task.stageKey, status: { in: [...OPENISH] } } });
    if (remaining === 0) {
      if (!stage.next) throw new BadRequestException('The process does not say where to go after this stage');
      await this.enterStage(tx, req, stage.next, actor, a);
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------ requests

  /** Starts a draft request on the latest published form and process of an active service. */
  async createDraft(input: { serviceId: string; applicantName: string; applicantEmail?: string; companyId?: string | null }, by: Requester) {
    const service = await this.prisma.service.findUnique({ where: { id: input.serviceId } });
    if (!service) throw new NotFoundException('Service not found');
    if (!service.processId) throw new BadRequestException('This service has no process');
    const [pv, fv] = await Promise.all([
      this.prisma.processVersion.findFirst({ where: { processId: service.processId, status: 'PUBLISHED' } }),
      service.formId ? this.prisma.formVersion.findFirst({ where: { formId: service.formId, status: 'PUBLISHED' } }) : null,
    ]);
    if (!pv) throw new BadRequestException('Publish the service’s process first');
    if (service.formId && !fv) throw new BadRequestException('Publish the service’s form first');
    if (!service.active && !by.canUseInactive) throw new BadRequestException('This service is not active');
    const checklist = await this.checklist(service.documentGroupId);

    const req = await this.prisma.$transaction(async (tx) => {
      const number = await this.nextNumber(tx);
      const created = await tx.request.create({
        data: {
          tenantId: requireTenantId(), number, serviceId: service.id, processVersionId: pv.id, formVersionId: fv?.id ?? null,
          applicantName: input.applicantName, applicantEmail: input.applicantEmail || null, status: 'DRAFT',
          createdById: by.kind === 'STAFF' ? by.id : null, customerId: by.kind === 'CUSTOMER' ? by.id : null, companyId: input.companyId ?? null,
          checklist: checklist ? (checklist as unknown as Prisma.InputJsonValue) : undefined,
        },
      });
      await this.event(tx, created.id, { type: 'created', summary: `Draft started${service.active ? '' : ' (test run of an inactive service)'}`, actor: { id: by.id, name: by.name } });
      return created;
    });
    await this.audit.record({ action: 'request.created', entityType: 'Request', entityId: req.id, summary: `Started ${req.number} for ${service.name}` });
    return req;
  }

  /**
   * Creates and submits a request whose data a module has already validated (company formation ...), in one
   * transaction. `before` runs first in the transaction (e.g. to create the company); `after` runs once the
   * request exists, before it enters its first stage.
   */
  async submitPrepared(
    input: PreparedRequest,
    by: Requester,
    steps: { before?: (tx: Tx) => Promise<{ companyId?: string } | void>; after?: (tx: Tx, req: Request) => Promise<void> } = {},
  ) {
    const service = await this.prisma.service.findUnique({ where: { id: input.serviceId } });
    if (!service?.processId) throw new BadRequestException('The service for this request is not set up');
    const pv = await this.prisma.processVersion.findFirst({ where: { processId: service.processId, status: 'PUBLISHED' } });
    if (!pv) throw new BadRequestException('The service’s process is not published');
    const a = newAfter();
    const actor = { id: by.id, name: by.name };
    const req = await this.prisma.$transaction(async (tx) => {
      const pre = steps.before ? await steps.before(tx) : undefined;
      const number = await this.nextNumber(tx);
      const created = await tx.request.create({
        data: {
          tenantId: requireTenantId(), number, serviceId: service.id, processVersionId: pv.id, formVersionId: null, source: input.source,
          data: input.data as Prisma.InputJsonValue, applicantName: input.applicantName, applicantEmail: input.applicantEmail || null, status: 'DRAFT',
          createdById: by.kind === 'STAFF' ? by.id : null, customerId: input.customerId ?? (by.kind === 'CUSTOMER' ? by.id : null),
          companyId: (pre && pre.companyId) ?? input.companyId ?? null, submittedAt: new Date(),
        },
      });
      await this.event(tx, created.id, { type: 'submitted', summary: 'Request submitted', actor, public: true });
      if (steps.after) await steps.after(tx, created);
      const r = await this.lock(tx, created.id);
      await this.enterStage(tx, r, this.def(r).initialStage, actor, a);
      return created;
    }, { timeout: 20_000 });
    await this.after(a);
    await this.audit.record({ action: 'request.submitted', entityType: 'Request', entityId: req.id, summary: `Submitted ${req.number} for ${service.name}` });
    return req;
  }

  async saveDraft(requestId: string, data: Record<string, unknown>, by: Requester) {
    const req = await this.prisma.request.findUnique({ where: { id: requestId }, include: { formVersion: true } });
    if (!req) throw new NotFoundException('Request not found');
    if (req.status !== 'DRAFT') throw new BadRequestException('Only drafts can be edited this way');
    if (req.source !== 'FORM') throw new BadRequestException('This request is edited through its own application');
    const schema = this.schema(req);
    const value = await this.validateData(schema, data, true, by, req.id);
    await this.prisma.$transaction(async (tx) => {
      await tx.request.update({ where: { id: req.id }, data: { data: value as Prisma.InputJsonValue } });
      await this.linkFiles(tx, schema, value, req.id);
    });
  }

  async submit(requestId: string, by: Requester) {
    const a = newAfter();
    const actor = { id: by.id, name: by.name };
    const pre = await this.prisma.request.findUnique({ where: { id: requestId }, include: { formVersion: true } });
    if (!pre) throw new NotFoundException('Request not found');
    if (pre.source !== 'FORM') throw new BadRequestException('This request is submitted through its own application');
    // Full validation (required fields, references) before taking the lock.
    await this.validateData(this.schema(pre), pre.data as Record<string, unknown>, false, by, pre.id);
    const req = await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, requestId);
      if (r.status !== 'DRAFT') throw new ConflictException('This request was already submitted');
      await tx.request.update({ where: { id: r.id }, data: { submittedAt: new Date() } });
      await this.event(tx, r.id, { type: 'submitted', summary: 'Request submitted', actor, public: true });
      await this.enterStage(tx, r, this.def(r).initialStage, actor, a);
      return r;
    });
    await this.after(a);
    await this.audit.record({ action: 'request.submitted', entityType: 'Request', entityId: req.id, summary: `Submitted ${req.number}` });
    return req;
  }

  /**
   * The applicant answers a need-more-info return: changed values go back to the waiting task(s).
   * For module-managed requests (source other than FORM) `data` is the full new snapshot, already validated.
   * With `opts.tx` the work joins the caller's transaction and the returned function must be called after it
   * commits (it queues jobs, assignments and notifications); otherwise that already happened.
   */
  async resubmit(requestId: string, data: Record<string, unknown> | null, by: Requester, opts: { tx?: Tx; summary?: string } = {}) {
    const a = newAfter();
    const actor = { id: by.id, name: by.name };
    const cal = await this.tenants.calendar();
    const work = async (tx: Tx) => {
      const r = await this.lock(tx, requestId);
      if (r.status !== 'NEED_MORE_INFO') throw new ConflictException('This request is not waiting for more information');
      const current = r.data as Record<string, unknown>;
      let value: Record<string, unknown>;
      if (r.source !== 'FORM') value = data ?? current;
      else {
        const allowed = r.returnedFields.length ? new Set(r.returnedFields) : null;
        const merged = { ...current };
        for (const [k, v] of Object.entries(data ?? {})) if (!allowed || allowed.has(k)) merged[k] = v;
        const schema = this.schema(r);
        value = await this.validateData(schema, merged, false, by, r.id);
        await this.linkFiles(tx, schema, value, r.id);
      }
      const changed = Object.keys({ ...current, ...value }).filter((k) => JSON.stringify(value[k]) !== JSON.stringify(current[k]));
      await tx.request.update({ where: { id: r.id }, data: { data: value as Prisma.InputJsonValue, status: 'IN_PROGRESS', returnedFields: [] } });
      // Only tasks waiting for the applicant come back; tasks staff put on hold stay on hold.
      const held = await tx.task.findMany({ where: { requestId: r.id, status: 'ON_HOLD', holdKind: 'APPLICANT' } });
      for (const t of held) {
        await tx.task.update({ where: { id: t.id }, data: { status: 'OPEN', heldAt: null, dueAt: this.resumedDue(t, cal) } });
        if (t.assigneeId) a.notify.push({ userId: t.assigneeId, title: `${r.number} is back`, body: `The applicant answered your request for information on "${t.name}".`, link: `/requests/${r.id}` });
      }
      await this.event(tx, r.id, {
        type: 'resubmitted', actor, public: true, data: { changed },
        summary: opts.summary ?? (changed.length ? `Applicant resubmitted (${changed.length} answer${changed.length === 1 ? '' : 's'} changed)` : 'Applicant resubmitted without changes'),
      });
      // A reopened task may already be done (e.g. the payment arrived by card meanwhile).
      const def = this.def(r);
      for (const t of held) {
        const stage = stageOf(def, t.stageKey);
        const tpl = stage?.tasks.find((x) => x.key === t.templateKey);
        if (stage && tpl && t.stageKey === r.stageKey) await this.autoComplete(tx, r, stage, t.id, tpl, a);
      }
      return r;
    };
    const req = opts.tx ? await work(opts.tx) : await this.prisma.$transaction(work, { timeout: 20_000 });
    const run = async () => {
      await this.after(a);
      await this.audit.record({ action: 'request.resubmitted', entityType: 'Request', entityId: req.id, summary: `Resubmitted ${req.number}` });
    };
    // Inside a caller's transaction, side effects must wait for its commit.
    if (opts.tx) return run;
    await run();
    return async () => undefined;
  }

  /** Completes open tasks of the current stage whose system steps say they are already done (e.g. after a card payment). */
  async runAutoActions(requestId: string) {
    const a = newAfter();
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, requestId);
      if (r.status !== 'IN_PROGRESS') return;
      const stage = stageOf(this.def(r), r.stageKey);
      if (!stage || stage.type !== 'WORK') return;
      const open = await tx.task.findMany({ where: { requestId, stageKey: stage.key, status: 'OPEN' } });
      for (const t of open) {
        const tpl = stage.tasks.find((x) => x.key === t.templateKey);
        if (tpl && (await this.autoComplete(tx, r, stage, t.id, tpl, a))) break;
      }
    }, { timeout: 20_000 });
    await this.after(a);
  }

  async cancel(requestId: string, reason: string, user: AuthUser) {
    const actor = { id: user.id, name: actorName(user) };
    const req = await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, requestId);
      if (['COMPLETED', 'REJECTED', 'CANCELLED'].includes(r.status)) throw new ConflictException('This request is already closed');
      if (r.status === 'DRAFT') throw new BadRequestException('Delete the draft instead');
      await tx.task.updateMany({ where: { requestId: r.id, status: { in: [...OPENISH] } }, data: { status: 'CANCELLED', completedAt: new Date() } });
      await tx.request.update({ where: { id: r.id }, data: { status: 'CANCELLED', closedAt: new Date(), returnedFields: [], cancelRequestedAt: null } });
      await this.event(tx, r.id, { type: 'cancelled', summary: `Cancelled: ${reason}`, actor, public: true, data: { reason } });
      for (const note of await this.hooks.cancelled(tx, r, actor, reason)) await this.event(tx, r.id, { type: 'cancel_effect', summary: note, actor: SYSTEM });
      return r;
    }, { timeout: 20_000 });
    await this.audit.record({ action: 'request.cancelled', entityType: 'Request', entityId: req.id, summary: `Cancelled ${req.number}: ${reason}` });
  }

  // ------------------------------------------------------------ back-office actions (Phase 4)

  /** New due time for a task coming off hold: the paused working time is added back. */
  private resumedDue(t: Pick<Task, 'heldAt' | 'dueAt'>, cal: Awaited<ReturnType<TenantsService['calendar']>>) {
    const pausedMinutes = t.heldAt ? workingMinutesBetween(t.heldAt, new Date(), cal) : 0;
    return t.dueAt && pausedMinutes ? addWorkingHours(t.dueAt, pausedMinutes / 60, cal) : t.dueAt;
  }

  private async reason(reason: string | undefined, what: string) {
    const r = reason?.trim();
    if (!r && (await this.rules.get()).requests.reasonRequired) throw new BadRequestException({ message: `Give a reason for ${what}`, fieldErrors: { reason: 'Give a reason' } });
    return r || undefined;
  }

  private async workableTask(taskId: string, user: AuthUser) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    if (!(await this.canWork(task, user))) throw new ForbiddenException('Pick up this task before changing it');
    return task;
  }

  /** Staff hold: the task waits (for a third party, a site visit …) and its SLA pauses until resumed. */
  async holdTask(taskId: string, reasonIn: string | undefined, user: AuthUser) {
    const task = await this.workableTask(taskId, user);
    const reason = await this.reason(reasonIn, 'putting the task on hold');
    const actor = { id: user.id, name: actorName(user) };
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, task.requestId);
      const res = await tx.task.updateMany({ where: { id: taskId, status: 'OPEN' }, data: { status: 'ON_HOLD', holdKind: 'STAFF', holdReason: reason ?? null, heldAt: new Date(), deferredUntil: null } });
      if (!res.count) throw new ConflictException('Only open tasks can be put on hold');
      await this.event(tx, task.requestId, { type: 'task_held', summary: `"${task.name}" put on hold${reason ? `: ${reason}` : ''}`, actor, data: { taskId, reason } });
    });
    await this.audit.record({ action: 'task.held', entityType: 'Task', entityId: taskId, summary: `"${task.name}" on hold${reason ? `: ${reason}` : ''}` });
  }

  async resumeTask(taskId: string, user: AuthUser) {
    const task = await this.workableTask(taskId, user);
    if (task.status !== 'ON_HOLD' || task.holdKind !== 'STAFF') throw new ConflictException(task.status === 'ON_HOLD' ? 'This task is waiting for the applicant' : 'This task is not on hold');
    const cal = await this.tenants.calendar();
    const actor = { id: user.id, name: actorName(user) };
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, task.requestId);
      if (r.status === 'NEED_MORE_INFO' && task.stageKey === r.stageKey) {
        // The applicant still has to answer; the task waits for them from now on.
        await tx.task.update({ where: { id: taskId }, data: { holdKind: 'APPLICANT', holdReason: null } });
      } else {
        await tx.task.update({ where: { id: taskId }, data: { status: 'OPEN', holdReason: null, heldAt: null, holdKind: 'APPLICANT', dueAt: this.resumedDue(task, cal) } });
      }
      await this.event(tx, task.requestId, { type: 'task_resumed', summary: `"${task.name}" resumed`, actor, data: { taskId } });
    });
    await this.audit.record({ action: 'task.resumed', entityType: 'Task', entityId: taskId, summary: `"${task.name}" resumed` });
  }

  /** "Do later": an open task moves to the Future tab until the given time (null brings it back now). */
  async deferTask(taskId: string, until: Date | null, user: AuthUser) {
    const task = await this.workableTask(taskId, user);
    if (task.status !== 'OPEN') throw new ConflictException('Only open tasks can be moved to later');
    if (until) {
      const max = (await this.rules.get()).requests.maxDeferDays;
      if (until.getTime() <= Date.now()) throw new BadRequestException({ message: 'Choose a time in the future', fieldErrors: { until: 'Choose a time in the future' } });
      if (until.getTime() > Date.now() + max * 86400000) throw new BadRequestException({ message: `A task can be moved at most ${max} days ahead`, fieldErrors: { until: `At most ${max} days ahead` } });
    }
    await this.prisma.task.update({ where: { id: taskId }, data: { deferredUntil: until } });
    await this.prisma.requestEvent.create({
      data: { tenantId: requireTenantId(), requestId: task.requestId, type: 'task_deferred', summary: until ? `"${task.name}" moved to later (${until.toISOString().slice(0, 16).replace('T', ' ')} UTC)` : `"${task.name}" brought back`, actorId: user.id, actorName: actorName(user), data: { taskId, until } },
    });
  }

  /** Fast track on or off: open tasks' remaining SLA time is scaled by Business rules → fast track SLA %. */
  async setFastTrack(requestId: string, on: boolean, reasonIn: string | undefined, user: AuthUser) {
    const reason = await this.reason(reasonIn, on ? 'fast-tracking the request' : 'removing the fast track');
    const share = (await this.rules.get()).requests.fastTrackSlaPercent / 100;
    const factor = on ? share : 1 / share;
    const cal = await this.tenants.calendar();
    const actor = { id: user.id, name: actorName(user) };
    const req = await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, requestId);
      if (!['IN_PROGRESS', 'NEED_MORE_INFO'].includes(r.status)) throw new ConflictException('Only open requests can be fast-tracked');
      if (r.fastTrack === on) throw new ConflictException(on ? 'This request is already fast-tracked' : 'This request is not fast-tracked');
      await tx.request.update({ where: { id: r.id }, data: { fastTrack: on } });
      const now = new Date();
      for (const t of await tx.task.findMany({ where: { requestId: r.id, status: { in: [...OPENISH] }, dueAt: { not: null } } })) {
        const from = t.status === 'ON_HOLD' && t.heldAt ? t.heldAt : now;
        const left = t.dueAt! > from ? workingMinutesBetween(from, t.dueAt!, cal) : 0;
        if (!left) continue;
        await tx.task.update({ where: { id: t.id }, data: { dueAt: addWorkingHours(from, (left * factor) / 60, cal), breachedAt: null } });
      }
      await this.event(tx, r.id, { type: on ? 'fast_tracked' : 'fast_track_removed', summary: `${on ? 'Fast-tracked' : 'Fast track removed'}${reason ? `: ${reason}` : ''}`, actor, data: { reason } });
      return r;
    });
    await this.audit.record({ action: on ? 'request.fast_tracked' : 'request.fast_track_removed', entityType: 'Request', entityId: requestId, summary: `${req.number}${reason ? `: ${reason}` : ''}` });
  }

  /** Stages a request has been through that it can be sent back to. */
  async reopenableStages(requestId: string) {
    const r = await this.prisma.request.findUnique({ where: { id: requestId }, include: { processVersion: true } });
    if (!r) throw new NotFoundException('Request not found');
    if (r.status !== 'IN_PROGRESS') return [];
    const visited = await this.prisma.task.findMany({ where: { requestId }, select: { stageKey: true }, distinct: ['stageKey'] });
    const keys = new Set(visited.map((v) => v.stageKey));
    return this.def(r).stages.filter((st) => st.type === 'WORK' && keys.has(st.key) && st.key !== r.stageKey).map((st) => ({ key: st.key, name: st.name }));
  }

  /** Sends an in-progress request back to an earlier stage: open tasks close and that stage's tasks open again. */
  async reopenStage(requestId: string, stageKey: string, reasonIn: string | undefined, user: AuthUser) {
    const reason = await this.reason(reasonIn, 'reopening the stage');
    const allowed = await this.reopenableStages(requestId);
    const target = allowed.find((x) => x.key === stageKey);
    if (!target) throw new BadRequestException('The request can only go back to a stage it has already been through');
    const a = newAfter();
    const actor = { id: user.id, name: actorName(user) };
    const req = await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, requestId);
      if (r.status !== 'IN_PROGRESS') throw new ConflictException('Only requests in progress can be sent back');
      await tx.task.updateMany({ where: { requestId: r.id, status: { in: [...OPENISH] } }, data: { status: 'CANCELLED', completedAt: new Date() } });
      await this.event(tx, r.id, { type: 'reopened', summary: `Sent back to ${target.name}${reason ? `: ${reason}` : ''}`, actor, data: { stage: stageKey, reason } });
      await this.enterStage(tx, r, stageKey, actor, a);
      return r;
    }, { timeout: 20_000 });
    await this.after(a);
    await this.audit.record({ action: 'request.reopened', entityType: 'Request', entityId: requestId, summary: `${req.number} sent back to ${target.name}${reason ? `: ${reason}` : ''}` });
  }

  /** Staff correct a request's answers outside a task ("update master data"). Every change is logged with its old value. */
  async updateData(requestId: string, data: Record<string, unknown>, reasonIn: string | undefined, user: AuthUser) {
    const reason = await this.reason(reasonIn, 'changing the answers');
    const pre = await this.prisma.request.findUnique({ where: { id: requestId }, include: { formVersion: true } });
    if (!pre) throw new NotFoundException('Request not found');
    if (pre.source !== 'FORM') throw new BadRequestException('Change this request’s details on its company record');
    if (!['IN_PROGRESS', 'NEED_MORE_INFO'].includes(pre.status)) throw new ConflictException('Only open requests can be changed');
    const schema = this.schema(pre);
    const known = new Set(allFields(schema).map((f) => f.key));
    const unknown = Object.keys(data).filter((k) => !known.has(k));
    if (unknown.length) throw new BadRequestException(`Unknown fields: ${unknown.join(', ')}`);
    const current = pre.data as Record<string, unknown>;
    const value = await this.validateData(schema, { ...current, ...data }, false, staffRequester(user), pre.id);
    const changed = Object.keys(data).filter((k) => JSON.stringify(value[k]) !== JSON.stringify(current[k]));
    if (!changed.length) return { changed };
    const actor = { id: user.id, name: actorName(user) };
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, requestId);
      await tx.request.update({ where: { id: requestId }, data: { data: value as Prisma.InputJsonValue } });
      await this.linkFiles(tx, schema, value, requestId);
      await this.event(tx, requestId, { type: 'data_changed', summary: `${actor.name} updated ${changed.join(', ')}${reason ? ` — ${reason}` : ''}`, actor, data: { changed, before: Object.fromEntries(changed.map((k) => [k, current[k]])), reason } });
    });
    await this.audit.record({ action: 'request.data_updated', entityType: 'Request', entityId: requestId, summary: `${pre.number}: ${changed.join(', ')}`, before: Object.fromEntries(changed.map((k) => [k, current[k]])), after: Object.fromEntries(changed.map((k) => [k, value[k]])) });
    return { changed };
  }

  /** The customer asks to cancel; the request keeps running until staff decide in the cancellation queue. */
  async requestCancellation(requestId: string, reasonIn: string, by: Requester) {
    const rules = await this.rules.get();
    if (!rules.requests.customerCanRequestCancellation) throw new ForbiddenException('Cancellation requests are not accepted online. Contact us instead.');
    const reason = reasonIn.trim();
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, requestId);
      if (!['IN_PROGRESS', 'NEED_MORE_INFO'].includes(r.status)) throw new ConflictException('Only requests in progress can be cancelled');
      if (r.cancelRequestedAt) throw new ConflictException('You have already asked to cancel this request');
      await tx.request.update({ where: { id: r.id }, data: { cancelRequestedAt: new Date(), cancelReason: reason } });
      await this.event(tx, r.id, { type: 'cancel_requested', summary: `Cancellation requested: ${reason}`, actor: { id: by.id, name: by.name }, public: true, data: { reason } });
    });
    await this.audit.record({ action: 'request.cancel_requested', entityType: 'Request', entityId: requestId, summary: `Cancellation requested: ${reason}` });
  }

  /** Staff accept (the request is cancelled) or decline (it carries on) a customer's cancellation request. */
  async decideCancellation(requestId: string, accept: boolean, note: string | undefined, user: AuthUser) {
    const r = await this.prisma.request.findUnique({ where: { id: requestId } });
    if (!r) throw new NotFoundException('Request not found');
    if (!r.cancelRequestedAt) throw new ConflictException('There is no cancellation request to decide');
    const text = note?.trim();
    if (accept) return this.cancel(requestId, `Customer asked: ${r.cancelReason ?? 'no reason given'}${text ? ` (${text})` : ''}`, user);
    if (!text) throw new BadRequestException({ message: 'Tell the customer why the request carries on', fieldErrors: { note: 'Give a reason' } });
    const actor = { id: user.id, name: actorName(user) };
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.lock(tx, requestId);
      if (!locked.cancelRequestedAt) throw new ConflictException('This cancellation request was already decided');
      await tx.request.update({ where: { id: requestId }, data: { cancelRequestedAt: null, cancelReason: null } });
      await this.event(tx, requestId, { type: 'cancel_declined', summary: `Cancellation request declined: ${text}`, actor, public: true, data: { note: text } });
    });
    await this.audit.record({ action: 'request.cancel_declined', entityType: 'Request', entityId: requestId, summary: `${r.number}: ${text}` });
  }

  async deleteDraft(requestId: string) {
    const req = await this.prisma.request.findUnique({ where: { id: requestId } });
    if (!req) throw new NotFoundException('Request not found');
    if (req.status !== 'DRAFT') throw new BadRequestException('Only drafts can be deleted; cancel submitted requests instead');
    await this.prisma.request.delete({ where: { id: requestId } });
    await this.audit.record({ action: 'request.draft_deleted', entityType: 'Request', entityId: requestId, summary: `Deleted draft ${req.number}` });
  }

  // ------------------------------------------------------------ tasks

  /** Roles that may pick up tasks in each queue the user belongs to. */
  async myQueueIds(user: AuthUser): Promise<string[]> {
    const roleIds = user.roles.map((r) => r.id);
    if (!roleIds.length) return [];
    const queues = await this.prisma.queue.findMany({ where: { roleIds: { hasSome: roleIds } }, select: { id: true } });
    return queues.map((q) => q.id);
  }

  async canWork(task: Pick<Task, 'assigneeId' | 'queueId'>, user: AuthUser) {
    if (user.permissions.includes('tasks.manage')) return true;
    if (!user.permissions.includes('tasks.work')) return false;
    if (task.assigneeId === user.id) return true;
    return false;
  }

  async claim(taskId: string, user: AuthUser) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    if (task.status !== 'OPEN') throw new ConflictException('This task is not open');
    const mine = await this.myQueueIds(user);
    if (!user.permissions.includes('tasks.manage') && (!task.queueId || !mine.includes(task.queueId))) throw new ForbiddenException('This task is not in one of your queues');
    const res = await this.prisma.task.updateMany({ where: { id: taskId, status: 'OPEN', assigneeId: null }, data: { assigneeId: user.id } });
    if (!res.count) throw new ConflictException('Someone else picked up this task');
    await this.prisma.requestEvent.create({ data: { tenantId: requireTenantId(), requestId: task.requestId, type: 'task_assigned', summary: `${actorName(user)} picked up "${task.name}"`, actorId: user.id, actorName: actorName(user) } });
  }

  /** Reassigns (or unassigns with null). Needs tasks.manage, except handing back your own task. */
  async assign(taskId: string, assigneeId: string | null, user: AuthUser) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId }, include: { request: true } });
    if (!task) throw new NotFoundException('Task not found');
    if (!['OPEN', 'ON_HOLD'].includes(task.status)) throw new ConflictException('This task is closed');
    const releasingOwn = assigneeId === null && task.assigneeId === user.id;
    if (!releasingOwn && !user.permissions.includes('tasks.manage')) throw new ForbiddenException('You cannot reassign tasks');
    let name = 'nobody';
    if (assigneeId) {
      const staff = await this.prisma.staffUser.findUnique({ where: { id: assigneeId } });
      if (!staff || staff.status !== 'ACTIVE') throw new BadRequestException('Choose an active staff member');
      name = `${staff.firstName} ${staff.lastName}`;
    }
    await this.prisma.task.update({ where: { id: taskId }, data: { assigneeId } });
    await this.prisma.requestEvent.create({
      data: { tenantId: requireTenantId(), requestId: task.requestId, type: 'task_assigned', summary: assigneeId ? `"${task.name}" assigned to ${name}` : `"${task.name}" returned to the queue`, actorId: user.id, actorName: actorName(user) },
    });
    if (assigneeId && assigneeId !== user.id) {
      await this.notifications.notify(assigneeId, { type: 'task', title: `New task: ${task.name}`, body: `${task.request.number} was assigned to you by ${actorName(user)}.`, link: `/requests/${task.requestId}` });
    }
    await this.audit.record({ action: 'task.assigned', entityType: 'Task', entityId: taskId, summary: `${task.request.number} "${task.name}" → ${name}` });
  }

  /**
   * Finishes a task with one of its actions. Staff may also change the fields the stage lets them edit.
   * With a return-to-applicant action, `returnedFields` lists what the applicant must fix (empty = anything).
   */
  async complete(taskId: string, input: { action: string; comment?: string; data?: Record<string, unknown>; returnedFields?: string[] }, user: AuthUser) {
    const a = newAfter();
    const actor = { id: user.id, name: actorName(user) };
    const pre = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!pre) throw new NotFoundException('Task not found');
    if (!(await this.canWork(pre, user))) throw new ForbiddenException('Pick up this task before working on it');

    const result = await this.prisma.$transaction(async (tx) => {
      const req = await this.lock(tx, pre.requestId);
      const task = await tx.task.findUnique({ where: { id: taskId } });
      if (!task || task.status !== 'OPEN') throw new ConflictException('This task is no longer open');
      const def = this.def(req);
      const stage = stageOf(def, task.stageKey);
      const template = stage?.tasks.find((t) => t.key === task.templateKey);
      const action: StageAction | undefined = template?.actions.find((x) => x.key === input.action);
      if (!stage || !template || !action) throw new BadRequestException('That action is not available for this task');
      const comment = input.comment?.trim() || undefined;
      if (action.requiresComment && !comment) throw new BadRequestException('Add a comment for this action');

      // Field edits allowed in this stage.
      const schema = this.schema(req);
      if (input.data && Object.keys(input.data).length) {
        if (req.source !== 'FORM') throw new BadRequestException('This request’s answers cannot be edited on the task');
        const editable = new Set(stage.editableFields ?? []);
        const bad = Object.keys(input.data).filter((k) => !editable.has(k));
        if (bad.length) throw new ForbiddenException(`These fields cannot be changed at this stage: ${bad.join(', ')}`);
        const current = req.data as Record<string, unknown>;
        const value = await this.validateData(schema, { ...current, ...input.data }, false, staffRequester(user), req.id);
        const changed = Object.keys(input.data).filter((k) => JSON.stringify(value[k]) !== JSON.stringify(current[k]));
        if (changed.length) {
          await tx.request.update({ where: { id: req.id }, data: { data: value as Prisma.InputJsonValue } });
          await this.linkFiles(tx, schema, value, req.id);
          await this.event(tx, req.id, { type: 'data_changed', summary: `${actor.name} updated ${changed.join(', ')}`, actor, data: { changed, before: Object.fromEntries(changed.map((k) => [k, current[k]])) } });
        }
      }

      await this.hooks.run(action.hooks, this.hookContext(tx, req, actor, task.stageKey, a, { action: action.key, comment }));
      if (action.email) a.jobs.push({ kind: 'email', tenantId: requireTenantId(), requestId: req.id, templateCode: action.email, stageKey: task.stageKey, comment });
      const known = new Set(allFields(schema).map((f) => f.key));
      const returned = action.returnToApplicant ? (input.returnedFields ?? []).filter((k) => known.has(k)) : [];
      const moved = await this.finish(tx, req, task, stage, action, actor, comment, a, returned);
      return { req, moved };
    }, { timeout: 20_000 });

    await this.after(a);
    await this.audit.record({ action: 'task.completed', entityType: 'Task', entityId: taskId, summary: `${result.req.number} "${pre.name}": ${input.action}` });
  }

  // ------------------------------------------------------------ assignment

  /**
   * Gives an unassigned task to the queue member with the fewest open tasks (ties: longest since last assignment).
   * Only active staff who perform tasks, are available and are not on leave today are considered.
   */
  async autoAssign(taskId: string): Promise<string | null> {
    const task = await this.prisma.task.findUnique({ where: { id: taskId }, include: { queue: true, request: { select: { number: true } } } });
    if (!task || task.status !== 'OPEN' || task.assigneeId || !task.autoAssign || !task.queue?.roleIds.length) return null;
    const today = new Date(`${await this.today()}T00:00:00.000Z`);
    const candidates = await this.prisma.staffUser.findMany({
      where: {
        status: 'ACTIVE', performsTasks: true, availability: 'AVAILABLE',
        roles: { some: { roleId: { in: task.queue.roleIds } } },
        leaves: { none: { startDate: { lte: today }, endDate: { gte: today } } },
      },
      select: { id: true, lastAssignedAt: true },
    });
    if (!candidates.length) return null;
    const loads = await this.prisma.task.groupBy({ by: ['assigneeId'], where: { status: 'OPEN', assigneeId: { in: candidates.map((c) => c.id) } }, _count: true });
    const load = (id: string) => loads.find((l) => l.assigneeId === id)?._count ?? 0;
    const pick = [...candidates].sort((x, y) => load(x.id) - load(y.id) || (x.lastAssignedAt?.getTime() ?? 0) - (y.lastAssignedAt?.getTime() ?? 0))[0];

    const res = await this.prisma.task.updateMany({ where: { id: task.id, status: 'OPEN', assigneeId: null }, data: { assigneeId: pick.id } });
    if (!res.count) return null;
    await this.prisma.staffUser.update({ where: { id: pick.id }, data: { lastAssignedAt: new Date() } });
    const who = await this.prisma.staffUser.findUnique({ where: { id: pick.id }, select: { firstName: true, lastName: true } });
    await this.prisma.requestEvent.create({
      data: { tenantId: requireTenantId(), requestId: task.requestId, type: 'task_assigned', summary: `"${task.name}" auto-assigned to ${who?.firstName} ${who?.lastName}`, actorName: 'System' },
    });
    await this.notifications.notify(pick.id, { type: 'task', title: `New task: ${task.name}`, body: `${task.request.number} is waiting for you${task.dueAt ? `, due ${task.dueAt.toISOString().slice(0, 16).replace('T', ' ')} UTC` : ''}.`, link: `/requests/${task.requestId}` });
    return pick.id;
  }

  /** Periodic pass for one tenant: retry assignment of waiting tasks and flag SLA breaches. */
  async sweep() {
    const waiting = await this.prisma.task.findMany({ where: { status: 'OPEN', assigneeId: null, autoAssign: true }, select: { id: true }, take: 500, orderBy: { createdAt: 'asc' } });
    let assigned = 0;
    for (const t of waiting) if (await this.autoAssign(t.id)) assigned++;

    const overdue = await this.prisma.task.findMany({ where: { status: 'OPEN', breachedAt: null, dueAt: { lt: new Date() } }, include: { request: { select: { number: true } } }, take: 500 });
    for (const t of overdue) {
      const res = await this.prisma.task.updateMany({ where: { id: t.id, breachedAt: null }, data: { breachedAt: new Date() } });
      if (!res.count) continue;
      await this.prisma.requestEvent.create({ data: { tenantId: requireTenantId(), requestId: t.requestId, type: 'sla_breached', summary: `"${t.name}" is past its SLA`, actorName: 'System' } });
      if (t.assigneeId) await this.notifications.notify(t.assigneeId, { type: 'sla', title: `Overdue: ${t.name}`, body: `${t.request.number} has passed its SLA.`, link: `/requests/${t.requestId}` }, { email: true });
    }
    return { assigned, breached: overdue.length };
  }
}
