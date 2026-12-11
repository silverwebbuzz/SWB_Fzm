import { z } from 'zod';

/**
 * Form layout built in the admin form builder:
 *   { sections: [{ key, title, fields: [{ key, type, label, required, validation, visibleIf ... }] }] }
 * Submissions are validated on the server against the exact version they were filled in on.
 */
export const FORM_FIELD_TYPES = ['text', 'textarea', 'number', 'email', 'phone', 'date', 'select', 'multiselect', 'radio', 'checkbox', 'file', 'master', 'info'] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

const KEY = /^[a-z][a-zA-Z0-9_]{0,39}$/;

export const FILE_ACCEPT = ['PDF', 'IMAGE', 'PDF_IMAGE'] as const;
export type FileAccept = (typeof FILE_ACCEPT)[number];
const ACCEPT_MIME: Record<FileAccept, RegExp> = { PDF: /^application\/pdf$/, IMAGE: /^image\/(jpeg|png|webp)$/, PDF_IMAGE: /^(application\/pdf|image\/(jpeg|png|webp))$/ };
export const acceptsMime = (accept: FileAccept | undefined, mime: string) => !accept || ACCEPT_MIME[accept].test(mime);
const option = z.object({ value: z.string().trim().min(1).max(80), label: z.string().trim().min(1).max(120), labelAr: z.string().trim().max(120).optional() });

export const formFieldSchema = z
  .object({
    key: z.string().regex(KEY, 'Field keys start with a lowercase letter and use letters, digits or _'),
    type: z.enum(FORM_FIELD_TYPES),
    label: z.string().trim().min(1).max(160),
    labelAr: z.string().trim().max(160).optional(),
    help: z.string().trim().max(500).optional(),
    helpAr: z.string().trim().max(500).optional(),
    placeholder: z.string().trim().max(120).optional(),
    required: z.boolean().optional(),
    width: z.enum(['full', 'half']).optional(),
    options: z.array(option).max(200).optional(),
    /** master: the master type to pick from. */
    masterType: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/).optional(),
    /** master: allow several items. */
    multiple: z.boolean().optional(),
    /** file: which files are accepted (any when absent). */
    accept: z.enum(FILE_ACCEPT).optional(),
    validation: z
      .object({
        min: z.number().optional(),
        max: z.number().optional(),
        minLength: z.number().int().min(0).max(10000).optional(),
        maxLength: z.number().int().min(1).max(10000).optional(),
        pattern: z.string().max(300).optional(),
        patternMessage: z.string().max(200).optional(),
        /** date: earliest/latest as YYYY-MM-DD or "today". */
        minDate: z.string().max(10).optional(),
        maxDate: z.string().max(10).optional(),
      })
      .optional(),
    /** Show the field only when another field has one of these values. */
    visibleIf: z.object({ field: z.string().regex(KEY), equals: z.array(z.union([z.string(), z.number(), z.boolean()])).min(1).max(20) }).optional(),
  })
  .superRefine((f, ctx) => {
    if (['select', 'multiselect', 'radio'].includes(f.type) && !f.options?.length) ctx.addIssue({ code: 'custom', message: `${f.label}: add at least one option` });
    if (f.type === 'master' && !f.masterType) ctx.addIssue({ code: 'custom', message: `${f.label}: choose the master list to pick from` });
    if (f.validation?.pattern) {
      try { new RegExp(f.validation.pattern); } catch { ctx.addIssue({ code: 'custom', message: `${f.label}: the pattern is not a valid regular expression` }); }
    }
  });

export const formSchemaSchema = z
  .object({
    sections: z
      .array(
        z.object({
          key: z.string().regex(KEY),
          title: z.string().trim().min(1).max(160),
          titleAr: z.string().trim().max(160).optional(),
          description: z.string().trim().max(1000).optional(),
          fields: z.array(formFieldSchema).max(150),
        }),
      )
      .max(30),
  })
  .superRefine((s, ctx) => {
    const sectionKeys = s.sections.map((x) => x.key);
    if (new Set(sectionKeys).size !== sectionKeys.length) ctx.addIssue({ code: 'custom', message: 'Section keys must be unique' });
    const fields = s.sections.flatMap((x) => x.fields);
    const keys = fields.map((f) => f.key);
    const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
    if (dupes.length) ctx.addIssue({ code: 'custom', message: `Field keys must be unique across the form: ${[...new Set(dupes)].join(', ')}` });
    fields.forEach((f, i) => {
      if (!f.visibleIf) return;
      const target = keys.indexOf(f.visibleIf.field);
      if (target < 0) ctx.addIssue({ code: 'custom', message: `${f.label}: "show when" points to a field that does not exist` });
      else if (target >= i) ctx.addIssue({ code: 'custom', message: `${f.label}: "show when" must point to a field earlier in the form` });
    });
  });

export type FormSchema = z.infer<typeof formSchemaSchema>;
export type FormField = z.infer<typeof formFieldSchema>;

export const EMPTY_FORM: FormSchema = { sections: [{ key: 'main', title: 'Details', fields: [] }] };

export const allFields = (s: FormSchema) => s.sections.flatMap((x) => x.fields);

/** One required document pinned on a request (from the service's document group). */
export interface ChecklistItem {
  key: string;
  documentTypeId: string;
  code: string;
  name: string;
  nameAr?: string;
  required: boolean;
  help?: string;
  accept?: FileAccept;
  hasExpiry?: boolean;
}

export const CHECKLIST_SECTION = 'requiredDocuments';

/** Field key for a document type code: doc_passport, doc_emirates_id ... */
export const checklistKey = (code: string) => `doc_${code.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`.slice(0, 36);

/**
 * The form a request is filled in on: its form version plus, when the service has a document group,
 * a last "Required documents" section with an upload (and expiry date where asked) per document.
 * Checklist fields whose key the form already uses are left out.
 */
export function withChecklist(schema: FormSchema | null | undefined, checklist: unknown): FormSchema {
  const base: FormSchema = schema ?? { sections: [] };
  const items = Array.isArray(checklist) ? (checklist as ChecklistItem[]) : [];
  if (!items.length) return base;
  const taken = new Set(allFields(base).map((f) => f.key));
  const fields: FormField[] = [];
  for (const d of items) {
    if (taken.has(d.key)) continue;
    fields.push({ key: d.key, type: 'file', label: d.name, labelAr: d.nameAr, help: d.help, required: d.required, accept: d.accept, width: d.hasExpiry ? 'half' : undefined });
    if (d.hasExpiry && !taken.has(`${d.key}_exp`)) {
      fields.push({ key: `${d.key}_exp`, type: 'date', label: `${d.name}: expiry date`, labelAr: d.nameAr ? `${d.nameAr}: تاريخ الانتهاء` : undefined, required: d.required, width: 'half', validation: { minDate: 'today' } });
    }
  }
  if (!fields.length) return base;
  return { sections: [...base.sections, { key: CHECKLIST_SECTION, title: 'Required documents', titleAr: 'المستندات المطلوبة', fields }] };
}
export const valueFields = (s: FormSchema) => allFields(s).filter((f) => f.type !== 'info');

export function isVisible(f: FormField, data: Record<string, unknown>): boolean {
  if (!f.visibleIf) return true;
  const v = data[f.visibleIf.field];
  const values = Array.isArray(v) ? v : [v];
  return values.some((x) => f.visibleIf!.equals.some((e) => String(e) === String(x)));
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[0-9 ()-]{6,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveDate(s: string | undefined, today: string) {
  return s === 'today' ? today : s;
}

export interface SubmissionResult {
  value: Record<string, unknown>;
  errors: Record<string, string>;
}

/**
 * Validates form values. `draft` checks types but not required fields. Values of hidden
 * fields (visibleIf false) and unknown keys are dropped. Master and file references are
 * checked for format here and for existence by the caller.
 */
export function validateSubmission(schema: FormSchema, input: Record<string, unknown>, opts: { draft: boolean; today: string }): SubmissionResult {
  const value: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const f of valueFields(schema)) {
    if (!isVisible(f, value)) continue;
    let v = input[f.key];
    if (typeof v === 'string') v = v.trim();
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) || (f.type === 'checkbox' && v === false && f.required);
    if (empty) {
      if (f.required && !opts.draft) errors[f.key] = 'This field is required';
      else if (f.type === 'checkbox' && v === false) value[f.key] = false;
      continue;
    }
    const val = f.validation ?? {};
    const fail = (m: string) => (errors[f.key] = m);
    switch (f.type) {
      case 'text':
      case 'textarea':
      case 'email':
      case 'phone': {
        const s = String(v);
        const max = val.maxLength ?? (f.type === 'textarea' ? 5000 : 300);
        if (s.length > max) fail(`At most ${max} characters`);
        else if (val.minLength && s.length < val.minLength) fail(`At least ${val.minLength} characters`);
        else if (f.type === 'email' && !EMAIL.test(s)) fail('Enter a valid email address');
        else if (f.type === 'phone' && !PHONE.test(s)) fail('Enter a valid phone number');
        else if (val.pattern && !new RegExp(`^(?:${val.pattern})$`).test(s)) fail(val.patternMessage || 'The value is not in the expected format');
        else value[f.key] = s;
        break;
      }
      case 'number': {
        const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
        if (!Number.isFinite(n)) fail('Enter a number');
        else if (val.min !== undefined && n < val.min) fail(`At least ${val.min}`);
        else if (val.max !== undefined && n > val.max) fail(`At most ${val.max}`);
        else value[f.key] = n;
        break;
      }
      case 'date': {
        const s = String(v).slice(0, 10);
        const min = resolveDate(val.minDate, opts.today);
        const max = resolveDate(val.maxDate, opts.today);
        if (!YMD.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) fail('Enter a date');
        else if (min && s < min) fail(`On or after ${min}`);
        else if (max && s > max) fail(`On or before ${max}`);
        else value[f.key] = s;
        break;
      }
      case 'select':
      case 'radio': {
        if (!f.options?.some((o) => o.value === String(v))) fail('Choose one of the options');
        else value[f.key] = String(v);
        break;
      }
      case 'multiselect': {
        const arr = Array.isArray(v) ? v.map(String) : [String(v)];
        if (arr.some((x) => !f.options?.some((o) => o.value === x))) fail('Choose from the options');
        else if (val.min !== undefined && arr.length < val.min) fail(`Choose at least ${val.min}`);
        else if (val.max !== undefined && arr.length > val.max) fail(`Choose at most ${val.max}`);
        else value[f.key] = [...new Set(arr)];
        break;
      }
      case 'checkbox':
        value[f.key] = v === true || v === 'true';
        break;
      case 'file': {
        if (typeof v !== 'string' || !UUID.test(v)) fail('Upload a file');
        else value[f.key] = v;
        break;
      }
      case 'master': {
        const arr = Array.isArray(v) ? v.map(String) : [String(v)];
        if (arr.some((x) => !UUID.test(x))) fail('Choose from the list');
        else if (!f.multiple && arr.length > 1) fail('Choose one item');
        else if (f.multiple && val.max !== undefined && arr.length > val.max) fail(`Choose at most ${val.max}`);
        else value[f.key] = f.multiple ? [...new Set(arr)] : arr[0];
        break;
      }
    }
  }
  return { value, errors };
}
