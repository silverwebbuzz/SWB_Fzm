'use client';
import { createContext, useContext } from 'react';
import type { Application, Catalog, Country, StepKey } from '@/lib/types';

export interface WizardContext {
  app: Application;
  catalog: Catalog;
  countries: Country[];
  /** Answers cannot be changed (waiting for payment, or submitted). */
  readOnly: boolean;
  /** Problems from the last save of this step (or from checkout), keyed by field. */
  errors: Record<string, string>;
  busy: boolean;
  /** Saves this step's answers; then moves to the next step, or leaves the wizard when `exit` is set. */
  save: (data: unknown, opts?: { exit?: boolean }) => Promise<Application | null>;
  go: (step: StepKey) => void;
  next: () => void;
  back: () => void;
  refresh: () => Promise<unknown>;
}

const Ctx = createContext<WizardContext | null>(null);
export const WizardProvider = Ctx.Provider;
export function useWizard() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useWizard must be used inside the wizard');
  return c;
}

/** A random key for a new person (letters and digits, as the API expects). */
export function newKey() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => chars[b % chars.length]).join('');
}
