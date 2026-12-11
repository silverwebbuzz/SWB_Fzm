import { z } from 'zod';

/**
 * A process is a set of stages. A WORK stage creates its tasks when the request enters it.
 * Staff finish a task by choosing one of its actions:
 *   - an action with `to` moves the request to that stage straight away (other open tasks of the stage close);
 *   - an action with `returnToApplicant` asks the applicant for more information; the task waits on hold
 *     until they resubmit, and the SLA clock stops meanwhile;
 *   - any other action just completes the task; once every task of the stage is done, the request
 *     moves to the stage's `next`.
 * An END stage closes the request as COMPLETED, REJECTED or CANCELLED.
 */
const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const key = z.string().regex(KEY, 'Keys use lowercase letters, digits or _ and start with a letter');

export const actionSchema = z.object({
  key,
  label: z.string().trim().min(1).max(60),
  labelAr: z.string().trim().max(60).optional(),
  to: key.optional(),
  returnToApplicant: z.boolean().optional(),
  requiresComment: z.boolean().optional(),
  style: z.enum(['primary', 'default', 'danger']).optional(),
  /** EMAIL template sent to the applicant when this action is chosen (e.g. the need-more-info message). */
  email: z.string().max(60).optional(),
  /** System steps run when this action is chosen (e.g. payment.confirm), from src/workflow/hooks.ts. */
  hooks: z.array(z.string().max(60)).max(5).optional(),
});

export const taskTemplateSchema = z.object({
  key,
  name: z.string().trim().min(1).max(120),
  nameAr: z.string().trim().max(120).optional(),
  queue: z.string().regex(/^[a-z][a-z0-9_]{1,59}$/, 'Choose a queue'),
  assignment: z.enum(['AUTO', 'MANUAL']).default('AUTO'),
  /** Working hours allowed for the task. */
  slaHours: z.number().positive().max(2000).optional(),
  instructions: z.string().trim().max(2000).optional(),
  actions: z.array(actionSchema).min(1, 'Add at least one action').max(8),
});

export const stageSchema = z.object({
  key,
  name: z.string().trim().min(1).max(120),
  nameAr: z.string().trim().max(120).optional(),
  /** Status label the applicant sees while the request is in this stage. */
  customerLabel: z.string().trim().max(120).optional(),
  type: z.enum(['WORK', 'END']),
  outcome: z.enum(['COMPLETED', 'REJECTED', 'CANCELLED']).optional(),
  tasks: z.array(taskTemplateSchema).max(10).default([]),
  next: key.optional(),
  /** Form fields the task assignee may edit in this stage; the rest are read-only. */
  editableFields: z.array(z.string().max(40)).max(150).optional(),
  /** Form fields hidden from staff in this stage. */
  hiddenFields: z.array(z.string().max(40)).max(150).optional(),
  /** On entering the stage: DOCUMENT templates to generate and attach. */
  documents: z.array(z.string().max(60)).max(10).optional(),
  /** On entering the stage: EMAIL templates sent to the applicant. */
  emails: z.array(z.string().max(60)).max(10).optional(),
  /** On entering the stage: WHATSAPP templates (logged until the WhatsApp integration in Phase 7). */
  whatsapp: z.array(z.string().max(60)).max(10).optional(),
  /** On entering the stage: system steps (e.g. company.activate), run before documents are generated. */
  hooks: z.array(z.string().max(60)).max(5).optional(),
});

export const definitionSchema = z.object({
  initialStage: key,
  stages: z.array(stageSchema).min(1).max(40),
});

export type ProcessDefinition = z.infer<typeof definitionSchema>;
export type Stage = z.infer<typeof stageSchema>;
export type TaskTemplate = z.infer<typeof taskTemplateSchema>;
export type StageAction = z.infer<typeof actionSchema>;

export const EMPTY_PROCESS: ProcessDefinition = {
  initialStage: 'review',
  stages: [
    { key: 'review', name: 'Review', type: 'WORK', next: 'completed', tasks: [] },
    { key: 'completed', name: 'Completed', type: 'END', outcome: 'COMPLETED', tasks: [] },
  ],
};

/**
 * Structural checks beyond the schema: references between stages, dead ends, unreachable stages.
 * Returns blocking errors and non-blocking warnings.
 */
export function checkDefinition(def: ProcessDefinition): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const byKey = new Map(def.stages.map((s) => [s.key, s]));
  if (byKey.size !== def.stages.length) errors.push('Stage keys must be unique');
  if (!byKey.has(def.initialStage)) errors.push(`The first stage "${def.initialStage}" does not exist`);
  else if (byKey.get(def.initialStage)!.type === 'END') errors.push('The first stage cannot be an end stage');

  for (const s of def.stages) {
    const where = `Stage "${s.name}"`;
    if (s.type === 'END') {
      if (!s.outcome) errors.push(`${where}: choose how the request ends`);
      if (s.tasks.length) errors.push(`${where}: an end stage has no tasks`);
      continue;
    }
    if (!s.tasks.length) errors.push(`${where}: add at least one task`);
    const taskKeys = s.tasks.map((t) => t.key);
    if (new Set(taskKeys).size !== taskKeys.length) errors.push(`${where}: task keys must be unique`);
    if (s.next && !byKey.has(s.next)) errors.push(`${where}: "then go to" points to a stage that does not exist`);
    if (s.next === s.key) errors.push(`${where}: a stage cannot continue to itself`);
    let needsNext = false;
    for (const t of s.tasks) {
      const actionKeys = t.actions.map((a) => a.key);
      if (new Set(actionKeys).size !== actionKeys.length) errors.push(`${where}, task "${t.name}": action keys must be unique`);
      for (const a of t.actions) {
        const at = `${where}, action "${a.label}"`;
        if (a.returnToApplicant && a.to) errors.push(`${at}: an action either returns to the applicant or moves to a stage, not both`);
        if (a.to && !byKey.has(a.to)) errors.push(`${at}: goes to a stage that does not exist`);
        if (a.returnToApplicant && !a.requiresComment) warnings.push(`${at}: returning to the applicant without a comment leaves them guessing`);
        if (!a.to && !a.returnToApplicant) needsNext = true;
      }
      if (!t.actions.some((a) => !a.returnToApplicant)) errors.push(`${where}, task "${t.name}": add an action that finishes the task`);
    }
    if (needsNext && !s.next) errors.push(`${where}: some actions only complete their task, so choose where the request goes once all tasks are done`);
  }

  // Reachability from the first stage.
  if (byKey.has(def.initialStage)) {
    const seen = new Set<string>();
    const stack = [def.initialStage];
    while (stack.length) {
      const k = stack.pop()!;
      if (seen.has(k) || !byKey.has(k)) continue;
      seen.add(k);
      const s = byKey.get(k)!;
      if (s.next) stack.push(s.next);
      for (const t of s.tasks) for (const a of t.actions) if (a.to) stack.push(a.to);
    }
    for (const s of def.stages) if (!seen.has(s.key)) warnings.push(`Stage "${s.name}" can never be reached`);
    if (![...seen].some((k) => byKey.get(k)?.type === 'END')) errors.push('No end stage can be reached, so requests could never finish');
  }
  return { errors, warnings };
}

/** Template, queue and field references used by a definition, for checking against the database. */
export function referencesOf(def: ProcessDefinition) {
  const uniq = (a: string[]) => [...new Set(a)];
  return {
    queues: uniq(def.stages.flatMap((s) => s.tasks.map((t) => t.queue))),
    documents: uniq(def.stages.flatMap((s) => s.documents ?? [])),
    emails: uniq(def.stages.flatMap((s) => [...(s.emails ?? []), ...s.tasks.flatMap((t) => t.actions.map((a) => a.email).filter((e): e is string => !!e))])),
    whatsapp: uniq(def.stages.flatMap((s) => s.whatsapp ?? [])),
    fields: uniq(def.stages.flatMap((s) => [...(s.editableFields ?? []), ...(s.hiddenFields ?? [])])),
    stageHooks: uniq(def.stages.flatMap((s) => s.hooks ?? [])),
    actionHooks: uniq(def.stages.flatMap((s) => s.tasks.flatMap((t) => t.actions.flatMap((a) => a.hooks ?? [])))),
  };
}
