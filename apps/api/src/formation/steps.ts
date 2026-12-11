import { z } from 'zod';

/**
 * The company formation wizard (M06): 14 steps, the last one being payment. Each step is saved only when its
 * answers pass the checks below; the review step and checkout run every check again over the whole application.
 * The checks that need the database (does the package exist, is the name taken ...) receive the facts they
 * need in `Lookups`, so this file stays pure and testable.
 */
export const STEPS = ['package', 'activities', 'company', 'visas', 'immigration', 'office', 'shareholders', 'manager', 'directors', 'ubo', 'business', 'addons', 'review', 'payment'] as const;
export type StepKey = (typeof STEPS)[number];
/** Steps with answers (payment is an action, not answers). */
export const DATA_STEPS = STEPS.filter((s) => s !== 'payment') as Exclude<StepKey, 'payment'>[];
export type DataStep = (typeof DATA_STEPS)[number];
/** The four people steps all edit one shared list of people (one person may be shareholder, director and manager). */
export const PEOPLE_STEPS: DataStep[] = ['shareholders', 'manager', 'directors', 'ubo'];

const UUID = z.uuid();
const YMD = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date');
const PHONE = z.string().trim().regex(/^\+?[0-9 ()-]{6,20}$/, 'Enter a valid phone number');
const EMAIL = z.string().trim().toLowerCase().email('Enter a valid email address').max(200);

export const OFFICE_TYPES = ['FLEXI_DESK', 'SHARED_OFFICE', 'PRIVATE_OFFICE'] as const;
export const TURNOVER = ['UP_TO_500K', '500K_2M', '2M_10M', 'OVER_10M'] as const;
export const FUNDS = ['PERSONAL_SAVINGS', 'BUSINESS_INCOME', 'INVESTORS', 'LOAN', 'INHERITANCE', 'OTHER'] as const;
export const PERSON_ROLES = ['SHAREHOLDER', 'DIRECTOR', 'MANAGER', 'SECRETARY', 'UBO'] as const;
export type PersonRole = (typeof PERSON_ROLES)[number];

/** Words a company name may not use without special approval. */
export const RESTRICTED_NAME_WORDS = ['bank', 'insurance', 'government', 'federal', 'ministry', 'royal', 'sheikh', 'police', 'municipality', 'university', 'emirates', 'dubai', 'abu dhabi', 'sharjah', 'islamic', 'national'];

export const personSchema = z.object({
  key: z.string().regex(/^[A-Za-z0-9]{4,24}$/),
  kind: z.enum(['INDIVIDUAL', 'CORPORATE']),
  roles: z.array(z.enum(PERSON_ROLES)).max(5).transform((r) => [...new Set(r)]),
  firstName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  corporateName: z.string().trim().max(160).optional(),
  /** Nationality (individuals) or place of incorporation (corporate). */
  countryId: UUID.optional(),
  dateOfBirth: YMD.optional(),
  passportNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{5,20}$/, '5-20 letters or digits').optional(),
  passportExpiry: YMD.optional(),
  registrationNumber: z.string().trim().max(60).optional(),
  email: EMAIL.optional(),
  phone: PHONE.optional(),
  sharePercent: z.number().min(0).max(100).optional(),
  passportFileId: UUID.optional(),
  photoFileId: UUID.optional(),
  coiFileId: UUID.optional(),
  /** UBO of a corporate shareholder: that shareholder's key. */
  throughKey: z.string().max(24).optional(),
});
export type Person = z.infer<typeof personSchema>;

const peopleSchema = z.object({ people: z.array(personSchema).min(1, 'Add at least one person').max(30) });

export const stepSchemas = {
  package: z.object({ packageId: UUID }),
  activities: z.object({ activityIds: z.array(UUID).min(1, 'Choose at least one activity').max(10, 'Choose at most 10 activities').transform((a) => [...new Set(a)]), primaryActivityId: UUID }),
  company: z.object({
    names: z.array(z.string().trim().max(100)).min(1).max(3).transform((n) => n.filter(Boolean)),
    nameAr: z.string().trim().max(120).optional(),
    legalFormId: UUID,
    shareCapital: z.number().int('Use whole dirhams').min(1000, 'At least AED 1,000').max(100_000_000),
    shareCount: z.number().int().min(1).max(1_000_000),
  }),
  visas: z.object({ visasRequested: z.number().int().min(0).max(100) }),
  immigration: z.object({ establishmentCard: z.boolean() }),
  office: z.object({ officeType: z.enum(OFFICE_TYPES), email: EMAIL, phone: PHONE, address: z.string().trim().max(300).optional() }),
  shareholders: peopleSchema,
  manager: peopleSchema,
  directors: peopleSchema,
  ubo: peopleSchema,
  business: z.object({
    description: z.string().trim().min(30, 'Describe the business in at least 30 characters').max(2000),
    turnover: z.enum(TURNOVER),
    sourceOfFunds: z.enum(FUNDS),
    countryIds: z.array(UUID).min(1, 'Choose at least one country').max(20).transform((a) => [...new Set(a)]),
    website: z.string().trim().max(200).optional(),
  }),
  addons: z.object({ codes: z.array(z.string().max(40)).max(20).transform((a) => [...new Set(a)]) }),
  review: z.object({ promoCode: z.string().trim().toUpperCase().max(40).optional(), declaration: z.literal(true, { error: 'Confirm the declaration to continue' }) }),
} satisfies Record<DataStep, z.ZodType>;

export interface ApplicationData {
  package?: z.infer<typeof stepSchemas.package>;
  activities?: z.infer<typeof stepSchemas.activities>;
  company?: z.infer<typeof stepSchemas.company>;
  visas?: z.infer<typeof stepSchemas.visas>;
  immigration?: z.infer<typeof stepSchemas.immigration>;
  office?: z.infer<typeof stepSchemas.office>;
  people?: Person[];
  business?: z.infer<typeof stepSchemas.business>;
  addons?: z.infer<typeof stepSchemas.addons>;
  review?: z.infer<typeof stepSchemas.review>;
}

/** Facts from the database the checks need. Only the ones a step uses must be filled in. */
export interface Lookups {
  today: string;
  pkg?: { id: string; active: boolean; visaQuota: number; licenceType?: string } | null;
  activities?: { id: string; active: boolean; licenceType?: string }[];
  legalForm?: { id: string; active: boolean; minShareholders?: number; maxShareholders?: number; corporateShareholders?: boolean } | null;
  /** Ids of active countries among those referenced. */
  countryIds?: Set<string>;
  addonCodes?: Set<string>;
  /** Lower-cased names of existing companies (other than rejected ones). */
  takenNames?: Set<string>;
  /** Files referenced by the step that the customer may use, with their type. */
  files?: Map<string, { mimeType: string }>;
  /** Problem with the promo code, if any. */
  promoProblem?: string | null;
}

export type FieldErrors = Record<string, string>;

/** Where a step's answers are kept in the application data. */
export const dataKeyOf = (step: DataStep): keyof ApplicationData => (PEOPLE_STEPS.includes(step) ? 'people' : (step as keyof ApplicationData));

/** Structural check of one step's answers. */
export function parseStep(step: DataStep, input: unknown): { value?: unknown; errors: FieldErrors } {
  const r = stepSchemas[step].safeParse(input);
  if (r.success) return { value: PEOPLE_STEPS.includes(step) ? (r.data as { people: Person[] }).people : r.data, errors: {} };
  const errors: FieldErrors = {};
  for (const i of r.error.issues) {
    errors[i.path.join('.') || '_'] ??= i.message;
  }
  return { errors };
}

const yearsBetween = (from: string, to: string) => {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
};

export const personName = (p: Person) => (p.kind === 'CORPORATE' ? p.corporateName ?? '' : `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim());

/** A person's own details are complete (KYC fields and documents). */
function checkPerson(p: Person, i: number, lk: Lookups, errors: FieldErrors) {
  const at = (f: string, m: string) => (errors[`people.${i}.${f}`] ??= m);
  const file = (f: 'passportFileId' | 'photoFileId' | 'coiFileId', required: boolean, accept: RegExp, label: string) => {
    const id = p[f];
    if (!id) return required ? at(f, `Upload the ${label}`) : undefined;
    const meta = lk.files?.get(id);
    if (!meta) return at(f, `Upload the ${label} again`);
    if (!accept.test(meta.mimeType)) at(f, f === 'photoFileId' ? 'Upload a JPG, PNG or WebP image' : 'Upload a PDF or an image');
  };
  if (!p.countryId || (lk.countryIds && !lk.countryIds.has(p.countryId))) at('countryId', p.kind === 'CORPORATE' ? 'Choose the country of incorporation' : 'Choose the nationality');
  if (!p.email) at('email', 'Enter an email address');
  if (p.kind === 'INDIVIDUAL') {
    if (!p.firstName) at('firstName', 'Enter the first name');
    if (!p.lastName) at('lastName', 'Enter the last name');
    if (!p.dateOfBirth) at('dateOfBirth', 'Enter the date of birth');
    else if (yearsBetween(p.dateOfBirth, lk.today) < 18) at('dateOfBirth', 'Must be 18 or older');
    if (!p.passportNumber) at('passportNumber', 'Enter the passport number');
    if (!p.passportExpiry) at('passportExpiry', 'Enter the passport expiry date');
    else if (p.passportExpiry <= lk.today) at('passportExpiry', 'The passport has expired');
    file('passportFileId', true, /^(application\/pdf|image\/(jpeg|png|webp))$/, 'passport copy');
    file('photoFileId', false, /^image\/(jpeg|png|webp)$/, 'photo');
  } else {
    if (!p.corporateName) at('corporateName', 'Enter the company name');
    if (!p.registrationNumber) at('registrationNumber', 'Enter the registration number');
    file('coiFileId', true, /^(application\/pdf|image\/(jpeg|png|webp))$/, 'certificate of incorporation');
  }
}

/** Rules for the people in one role (or all roles when `focus` is undefined). */
export function checkPeople(people: Person[], lk: Lookups, focus?: DataStep): FieldErrors {
  const errors: FieldErrors = {};
  const has = (p: Person, r: PersonRole) => p.roles.includes(r);
  const keys = people.map((p) => p.key);
  if (new Set(keys).size !== keys.length) errors.people = 'Each person needs a unique key';
  const all = !focus;
  const touched = new Set<number>();

  if (all || focus === 'shareholders') {
    const sh = people.filter((p) => has(p, 'SHAREHOLDER'));
    const lf = lk.legalForm;
    if (!sh.length) errors['people'] = 'Add at least one shareholder';
    else if (lf?.minShareholders && sh.length < lf.minShareholders) errors['people'] = `This company type needs at least ${lf.minShareholders} shareholders`;
    else if (lf?.maxShareholders && sh.length > lf.maxShareholders) errors['people'] = `This company type allows at most ${lf.maxShareholders} shareholders`;
    const total = sh.reduce((s, p) => s + (p.sharePercent ?? 0), 0);
    if (sh.length && Math.abs(total - 100) > 0.001) errors['shares'] = `Shares must add up to 100% (now ${Math.round(total * 100) / 100}%)`;
    people.forEach((p, i) => {
      if (!has(p, 'SHAREHOLDER')) return;
      touched.add(i);
      if (!p.sharePercent || p.sharePercent <= 0) errors[`people.${i}.sharePercent`] = 'Enter the share percentage';
      if (p.kind === 'CORPORATE' && lf && lf.corporateShareholders === false) errors[`people.${i}.kind`] = 'This company type does not allow corporate shareholders';
    });
  }
  if (all || focus === 'manager') {
    const m = people.map((p, i) => [p, i] as const).filter(([p]) => has(p, 'MANAGER'));
    if (m.length !== 1) errors['manager'] = 'Choose exactly one manager';
    for (const [p, i] of m) {
      touched.add(i);
      if (p.kind !== 'INDIVIDUAL') errors[`people.${i}.kind`] = 'The manager must be a person, not a company';
    }
  }
  if (all || focus === 'directors') {
    const d = people.map((p, i) => [p, i] as const).filter(([p]) => has(p, 'DIRECTOR'));
    if (!d.length) errors['directors'] = 'Add at least one director';
    for (const [p, i] of d) {
      touched.add(i);
      if (p.kind !== 'INDIVIDUAL') errors[`people.${i}.kind`] = 'Directors must be people, not companies';
    }
  }
  if (all || focus === 'ubo') {
    const u = people.map((p, i) => [p, i] as const).filter(([p]) => has(p, 'UBO'));
    if (!u.length) errors['ubo'] = 'Declare at least one ultimate beneficial owner';
    const corporates = people.filter((p) => has(p, 'SHAREHOLDER') && p.kind === 'CORPORATE');
    for (const [p, i] of u) {
      touched.add(i);
      if (p.kind !== 'INDIVIDUAL') errors[`people.${i}.kind`] = 'A beneficial owner must be a person';
      if (p.throughKey && !corporates.some((c) => c.key === p.throughKey)) errors[`people.${i}.throughKey`] = 'Choose one of the corporate shareholders';
    }
    people.forEach((p, i) => {
      if (has(p, 'SHAREHOLDER') && p.kind === 'INDIVIDUAL' && (p.sharePercent ?? 0) >= 25 && !has(p, 'UBO')) errors[`people.${i}.roles`] = 'Owns 25% or more, so must be declared as a beneficial owner';
    });
    for (const c of corporates) {
      if (!u.some(([p]) => p.throughKey === c.key)) errors['ubo'] ??= `Declare who ultimately owns ${personName(c) || 'the corporate shareholder'}`;
    }
  }
  if (all) people.forEach((p, i) => { if (!p.roles.length) errors[`people.${i}.roles`] = 'Give this person a role or remove them'; touched.add(i); });
  for (const i of touched) checkPerson(people[i], i, lk, errors);
  return errors;
}

/** Normalises a company name for comparison. */
export const nameKey = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');

/** Problem with a proposed company name, or null. */
export function nameProblem(name: string, takenNames?: Set<string>): string | null {
  if (name.length < 3) return 'At least 3 characters';
  if (!/^[A-Za-z0-9 &.,'()-]+$/.test(name)) return 'Use English letters, digits, spaces and & . , \' ( ) -';
  if (!/[A-Za-z]/.test(name)) return 'Include at least one letter';
  const lower = nameKey(name);
  const word = RESTRICTED_NAME_WORDS.find((w) => new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(lower));
  if (word) return `"${word}" needs special approval and cannot be used online`;
  if (takenNames?.has(lower)) return 'A company with this name already exists';
  return null;
}

/** Rules beyond the structure for one step, given the answers so far. */
export function checkStep(step: DataStep, value: unknown, data: ApplicationData, lk: Lookups): FieldErrors {
  const errors: FieldErrors = {};
  switch (step) {
    case 'package': {
      if (!lk.pkg || !lk.pkg.active) errors.packageId = 'Choose one of the packages';
      break;
    }
    case 'activities': {
      const v = value as NonNullable<ApplicationData['activities']>;
      const found = lk.activities ?? [];
      if (v.activityIds.some((id) => !found.some((a) => a.id === id && a.active))) errors.activityIds = 'Choose activities from the list';
      else if (lk.pkg?.licenceType && found.some((a) => a.licenceType && a.licenceType !== lk.pkg!.licenceType)) errors.activityIds = 'Some activities need a different licence type than your package';
      if (!v.activityIds.includes(v.primaryActivityId)) errors.primaryActivityId = 'The main activity must be one of the chosen activities';
      break;
    }
    case 'company': {
      const v = value as NonNullable<ApplicationData['company']>;
      if (!v.names.length) errors['names.0'] = 'Propose at least one name';
      const seen = new Set<string>();
      v.names.forEach((n, i) => {
        const p = nameProblem(n, lk.takenNames);
        if (p) errors[`names.${i}`] = p;
        else if (seen.has(nameKey(n))) errors[`names.${i}`] = 'Each proposed name must be different';
        seen.add(nameKey(n));
      });
      if (!lk.legalForm || !lk.legalForm.active) errors.legalFormId = 'Choose a company type';
      if (v.shareCapital % v.shareCount !== 0) errors.shareCount = 'Share capital must divide evenly into shares';
      break;
    }
    case 'visas': {
      const v = value as NonNullable<ApplicationData['visas']>;
      const quota = lk.pkg?.visaQuota ?? 0;
      if (v.visasRequested > quota) errors.visasRequested = quota ? `Your package includes up to ${quota} visas` : 'Your package does not include visas';
      break;
    }
    case 'immigration': {
      const v = value as NonNullable<ApplicationData['immigration']>;
      if ((data.visas?.visasRequested ?? 0) > 0 && !v.establishmentCard) errors.establishmentCard = 'Visas need an establishment card';
      break;
    }
    case 'shareholders':
    case 'manager':
    case 'directors':
    case 'ubo':
      Object.assign(errors, checkPeople(value as Person[], lk, step));
      break;
    case 'business': {
      const v = value as NonNullable<ApplicationData['business']>;
      if (lk.countryIds && v.countryIds.some((id) => !lk.countryIds!.has(id))) errors.countryIds = 'Choose countries from the list';
      break;
    }
    case 'addons': {
      const v = value as NonNullable<ApplicationData['addons']>;
      if (v.codes.some((c) => !lk.addonCodes?.has(c))) errors.codes = 'Choose add-ons from the list';
      break;
    }
    case 'review': {
      if (lk.promoProblem) errors.promoCode = lk.promoProblem;
      break;
    }
    case 'office':
      break;
  }
  return errors;
}

/** Steps that must be answered (in order) before `step` can be saved. */
export function missingBefore(step: StepKey, completed: string[]): StepKey[] {
  const idx = STEPS.indexOf(step);
  return STEPS.slice(0, idx).filter((s) => s !== 'payment' && !completed.includes(s));
}

/** Every file id the application refers to (people documents). */
export function fileIdsOf(data: ApplicationData): string[] {
  return (data.people ?? []).flatMap((p) => [p.passportFileId, p.photoFileId, p.coiFileId]).filter((x): x is string => !!x);
}
