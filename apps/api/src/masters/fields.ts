import { z } from 'zod';

/** Field types a master type can have beyond the built-in code, name, Arabic name, active and sort order. */
export const FIELD_TYPES = ['text', 'textarea', 'number', 'money', 'boolean', 'date', 'select', 'reference'] as const;
export type MasterFieldType = (typeof FIELD_TYPES)[number];

export interface MasterField {
  key: string;
  label: string;
  labelAr?: string;
  type: MasterFieldType;
  required?: boolean;
  /** select: the allowed values. */
  options?: { value: string; label: string; labelAr?: string }[];
  /** reference: the master type the value points to (stored as that item's id). */
  refType?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  /** Show as a column in the admin list. */
  inList?: boolean;
}

const KEY = /^[a-z][a-zA-Z0-9_]{0,39}$/;
const RESERVED = new Set(['id', 'code', 'name', 'nameAr', 'active', 'sortOrder', 'createdAt', 'updatedAt']);

export const masterFieldSchema = z
  .object({
    key: z.string().regex(KEY, 'Field keys start with a lowercase letter and use letters, digits or _').refine((k) => !RESERVED.has(k), 'This field key is reserved'),
    label: z.string().trim().min(1).max(80),
    labelAr: z.string().trim().max(80).optional(),
    type: z.enum(FIELD_TYPES),
    required: z.boolean().optional(),
    options: z.array(z.object({ value: z.string().trim().min(1).max(60), label: z.string().trim().min(1).max(80), labelAr: z.string().trim().max(80).optional() })).max(100).optional(),
    refType: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    maxLength: z.number().int().min(1).max(5000).optional(),
    inList: z.boolean().optional(),
  })
  .superRefine((f, ctx) => {
    if (f.type === 'select' && !f.options?.length) ctx.addIssue({ code: 'custom', message: `${f.key}: a select field needs options` });
    if (f.type === 'reference' && !f.refType) ctx.addIssue({ code: 'custom', message: `${f.key}: a reference field needs the master type it points to` });
    if (f.options && new Set(f.options.map((o) => o.value)).size !== f.options.length) ctx.addIssue({ code: 'custom', message: `${f.key}: option values must be unique` });
  });

export const masterFieldsSchema = z.array(masterFieldSchema).max(40).superRefine((fields, ctx) => {
  const keys = fields.map((f) => f.key);
  if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Field keys must be unique' });
});

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates and normalises an item's attributes against its type's fields. Unknown keys are dropped,
 * empty strings become absent, numbers given as text are converted (CSV import).
 */
export function validateAttributes(fields: MasterField[], input: Record<string, unknown>): { value: Record<string, unknown>; errors: string[] } {
  const value: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const f of fields) {
    let v = input[f.key];
    if (typeof v === 'string') v = v.trim();
    if (v === '' || v === null || v === undefined) {
      if (f.required) errors.push(`${f.label} is required`);
      continue;
    }
    switch (f.type) {
      case 'text':
      case 'textarea': {
        const s = String(v);
        const limit = f.maxLength ?? (f.type === 'text' ? 200 : 2000);
        if (s.length > limit) errors.push(`${f.label} must be at most ${limit} characters`);
        else value[f.key] = s;
        break;
      }
      case 'number':
      case 'money': {
        const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
        if (!Number.isFinite(n)) errors.push(`${f.label} must be a number`);
        else if (f.min !== undefined && n < f.min) errors.push(`${f.label} must be at least ${f.min}`);
        else if (f.max !== undefined && n > f.max) errors.push(`${f.label} must be at most ${f.max}`);
        else value[f.key] = f.type === 'money' ? Math.round(n * 100) / 100 : n;
        break;
      }
      case 'boolean': {
        const s = String(v).toLowerCase();
        if (typeof v === 'boolean') value[f.key] = v;
        else if (['true', 'yes', '1', 'y'].includes(s)) value[f.key] = true;
        else if (['false', 'no', '0', 'n'].includes(s)) value[f.key] = false;
        else errors.push(`${f.label} must be yes or no`);
        break;
      }
      case 'date': {
        const s = String(v).slice(0, 10);
        if (!YMD.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) errors.push(`${f.label} must be a date (YYYY-MM-DD)`);
        else value[f.key] = s;
        break;
      }
      case 'select': {
        const s = String(v);
        if (!f.options?.some((o) => o.value === s)) errors.push(`${f.label} must be one of: ${f.options?.map((o) => o.value).join(', ')}`);
        else value[f.key] = s;
        break;
      }
      case 'reference':
        // Existence is checked by the service, which can see the database.
        value[f.key] = String(v);
        break;
    }
  }
  return { value, errors };
}
