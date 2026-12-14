import { BadRequestException, Injectable } from '@nestjs/common';
import type { Request } from '@prisma/client';
import type { TenantTx } from '../prisma/prisma.service';

export type HookActor = { id: string; name: string } | null;

export interface HookContext {
  tx: TenantTx;
  request: Request;
  actor: HookActor;
  stageKey: string;
  /** The action chosen, for action hooks. */
  action?: string;
  comment?: string;
  /** Work to run once the transaction has committed (queue jobs, emails). */
  defer: (fn: () => Promise<void>) => void;
}

export interface HookDefinition {
  key: string;
  label: string;
  description: string;
  /** Where the hook may be attached in a process: on entering a stage, or when a task action is chosen. */
  on: ('stage' | 'action')[];
  run(ctx: HookContext): Promise<void>;
  /**
   * Action hooks only: when this returns true for a task that has just opened, the engine completes the task
   * with that action straight away (for example, the payment review task when the invoice is already paid).
   */
  ready?(tx: TenantTx, request: Request): Promise<boolean>;
}

/**
 * Called inside the transaction that cancels a request, so modules can close what hangs off it
 * (unpaid invoices, a company still in formation). Returns lines for the request's internal log.
 */
export type CancelListener = (tx: TenantTx, request: Request, actor: HookActor, reason: string) => Promise<string[] | void>;

/**
 * System steps a process can run: modules (billing, formation ...) register them at start-up, process
 * builders attach them to stages and actions by key, and the workflow engine runs them inside the
 * transaction that moves the request, so a failing hook rolls the whole step back.
 */
@Injectable()
export class WorkflowHooks {
  private readonly hooks = new Map<string, HookDefinition>();
  private readonly cancelListeners: CancelListener[] = [];

  onCancel(fn: CancelListener) {
    this.cancelListeners.push(fn);
  }

  async cancelled(tx: TenantTx, request: Request, actor: HookActor, reason: string): Promise<string[]> {
    const notes: string[] = [];
    for (const fn of this.cancelListeners) notes.push(...((await fn(tx, request, actor, reason)) ?? []));
    return notes;
  }

  register(def: HookDefinition) {
    this.hooks.set(def.key, def);
  }

  get(key: string) {
    return this.hooks.get(key);
  }

  list() {
    return [...this.hooks.values()].map(({ key, label, description, on }) => ({ key, label, description, on }));
  }

  async run(keys: string[] | undefined, ctx: HookContext) {
    for (const key of keys ?? []) {
      const hook = this.hooks.get(key);
      if (!hook) throw new BadRequestException(`The process uses a system step "${key}" that this server does not know`);
      await hook.run(ctx);
    }
  }
}
