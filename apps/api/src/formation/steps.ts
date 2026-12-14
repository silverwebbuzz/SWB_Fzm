import { z } from 'zod';

/**
 * The company formation wizard (M06): nine steps, the last one being payment. Each step is saved only when its
 * answers pass the checks below; checkout runs every check again over the whole application. The checks that
 * need the database (does the package exist, is the name taken ...) or the free zone's business rules receive
 * what they need in `Lookups`, so this file stays pure and testable.
 */
export const STEPS = ['package', 'activities', 'company', 'shareholders', 'managers', 'remarks', 'terms', 'review', 'payment'] as const;
export type StepKey = (typeof STEPS)[number];
/** Steps with answers (payment is an action, not answers). */
export const DATA_STEPS = STEPS.filter((s) => s !== 'payment') as Exclude<StepKey, 'payment'>[];
export type DataStep = (typeof DATA_STEPS)[number];
/** Both people steps edit one shared list of people (one person may be shareholder, director and manager). */
export const PEOPLE_STEPS: DataStep[] = ['shareholders', 'managers'];

const UUID = z.uuid();
const YMD = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date');
const PHONE = z.string().trim().regex(/^\+?[0-9 ()-]{6,20}$/, 'Enter a valid phone number');
const EMAIL = z.string().trim().toLowerCase().email('Enter a valid email address').max(200);
const unique = <T>(a: T[]) => [...new Set(a)];

export const FORMATION_TYPES = ['STANDARD', 'FAWRI', 'REDOMICILIATION'] as const;
export const NAME_LANGUAGES = ['EN', 'AR'] as const;
export const NAME_TRANSLATIONS = ['DIRECT', 'PHONETIC', 'OWN'] as const;
export const ACTIVITY_METHODS = ['GUIDED', 'SEARCH'] as const;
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
  roles: z.array(z.enum(PERSON_ROLES)).max(5).transform(unique),
  firstName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  fullNameAr: z.string().trim().max(160).optional(),
  corporateName: z.string().trim().max(160).optional(),
  /** Nationality (individuals) or place of incorporation (corporate). */
  countryId: UUID.optional(),
  placeOfBirthId: UUID.optional(),
  dateOfBirth: YMD.optional(),
  passportNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{5,20}$/, '5-20 letters or digits').optional(),
  passportCountryId: UUID.optional(),
  passportIssuePlace: z.string().trim().max(80).optional(),
  passportIssueDate: YMD.optional(),
  passportExpiry: YMD.optional(),
  registrationNumber: z.string().trim().max(60).optional(),
  email: EMAIL.optional(),
  phone: PHONE.optional(),
  /** Complete residential (or registered) address. */
  address: z.string().trim().max(300).optional(),
  addressCountryId: UUID.optional(),
  city: z.string().trim().max(80).optional(),
  /** Immigration pre-check answers (asked when the business rule is on). */
  visitedUae: z.boolean().optional(),
  hasResidenceVisa: z.boolean().optional(),
  insideUae: z.boolean().optional(),
  sharePercent: z.number().min(0).max(100).optional(),
  passportFileId: UUID.optional(),
  passportSpecialFileId: UUID.optional(),
  photoFileId: UUID.optional(),
  coiFileId: UUID.optional(),
  /** UBO of a corporate shareholder: that shareholder's key. */
  throughKey: z.string().max(24).optional(),
});
export type Person = z.infer<typeof personSchema>;

const peopleSchema = z.object({ people: z.array(personSchema).min(1, 'Add at least one person').max(30) });

export const stepSchemas = {
  package: z.object({
    formationType: z.enum(FORMATION_TYPES, { error: 'Choose a formation type' }),
    legalFormId: UUID,
    packageId: UUID,
    visasRequested: z.number().int().min(0).max(100),
    establishmentCard: z.boolean(),
    addonCodes: z.array(z.string().max(40)).max(20).transform(unique),
  }),
  activities: z.object({
    method: z.enum(ACTIVITY_METHODS),
    activityIds: z.array(UUID).min(1, 'Choose at least one activity').max(30).transform(unique),
    primaryActivityId: UUID,
    description: z.string().trim().min(30, 'Describe the business in at least 30 characters').max(2000),
    turnover: z.enum(TURNOVER),
    sourceOfFunds: z.enum(FUNDS),
    countryIds: z.array(UUID).min(1, 'Choose at least one country').max(20).transform(unique),
    website: z.string().trim().max(200).optional(),
  }),
  company: z.object({
    useReservedName: z.boolean(),
    reservedName: z.string().trim().max(100).optional(),
    reservationFileId: UUID.optional(),
    language: z.enum(NAME_LANGUAGES).optional(),
    names: z.array(z.string().trim().max(100)).max(3).default([]),
    translation: z.enum(NAME_TRANSLATIONS).optional(),
    translatedName: z.string().trim().max(120).optional(),
    shareCapital: z.number().int('Use whole dirhams').min(1000, 'At least AED 1,000').max(100_000_000),
    shareCount: z.number().int().min(1).max(1_000_000),
    officeType: z.enum(OFFICE_TYPES),
    email: EMAIL,
    phone: PHONE,
    address: z.string().trim().max(300).optional(),
  }),
  shareholders: peopleSchema,
  managers: peopleSchema,
  remarks: z.object({ hasRemarks: z.boolean(), text: z.string().trim().max(2000).optional() }),
  terms: z.object({ accepted: z.literal(true, { error: 'Accept the terms and conditions to continue' }) }),
  review: z.object({ promoCode: z.string().trim().toUpperCase().max(40).optional() }),
} satisfies Record<DataStep, z.ZodType>;

export interface ApplicationData {
  package?: z.infer<typeof stepSchemas.package>;
  activities?: z.infer<typeof stepSchemas.activities>;
  company?: z.infer<typeof stepSchemas.company>;
  people?: Person[];
  remarks?: z.infer<typeof stepSchemas.remarks>;
  terms?: z.infer<typeof stepSchemas.terms>;
  review?: z.infer<typeof stepSchemas.review>;
}

/** The formation rules from Settings → Business rules that the checks use. */
export interface FormationRules {
  formationTypes: string[];
  preferredNames: number;
  allowReservedName: boolean;
  translationMethods: string[];
  maxActivities: number;
  guidedActivitySelection: boolean;
  passportSpecialPageRequired: boolean;
  immigrationQuestions: boolean;
}

/** Facts from the database the checks need. Only the ones a step uses must be filled in. */
export interface Lookups {
  today: string;
  rules?: FormationRules;
  pkg?: { id: string; active: boolean; visaQuota: number; licenceType?: string } | null;
  activities?: { id: string; active: boolean; licenceType?: string; notOnline?: boolean }[];
  legalForm?: { id: string; active: boolean; minShareholders?: number; maxShareholders?: number; corporateShareholders?: boolean } | null;
  /** Ids of active countries among those referenced. */
  countryIds?: Set<string>;
  addonCodes?: Set<string>;
  /** Lower-cased names (English and Arabic) of existing companies (other than rejected ones). */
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

const DOC = /^(application\/pdf|image\/(jpeg|png|webp))$/;
const IMAGE = /^image\/(jpeg|png|webp)$/;

/** Problem with an uploaded file the step refers to, or null. */
function fileProblem(id: string | undefined, required: boolean, lk: Lookups, label: string, accept = DOC): string | null {
  if (!id) return required ? `Upload the ${label}` : null;
  const meta = lk.files?.get(id);
  if (!meta) return `Upload the ${label} again`;
  if (!accept.test(meta.mimeType)) return accept === IMAGE ? 'Upload a JPG, PNG or WebP image' : 'Upload a PDF or an image';
  return null;
}

/** A person's own details are complete (KYC fields and documents). */
function checkPerson(p: Person, i: number, lk: Lookups, errors: FieldErrors) {
  const at = (f: string, m: string) => (errors[`people.${i}.${f}`] ??= m);
  const country = (f: 'countryId' | 'placeOfBirthId' | 'addressCountryId' | 'passportCountryId', m: string) => {
    const v = p[f];
    if (!v || (lk.countryIds && !lk.countryIds.has(v))) at(f, m);
  };
  const file = (f: 'passportFileId' | 'passportSpecialFileId' | 'photoFileId' | 'coiFileId', required: boolean, label: string, accept?: RegExp) => {
    const m = fileProblem(p[f], required, lk, label, accept);
    if (m) at(f, m);
  };
  const rules = lk.rules;
  country('countryId', p.kind === 'CORPORATE' ? 'Choose the country of incorporation' : 'Choose the nationality');
  if (!p.email) at('email', 'Enter an email address');
  if (!p.phone) at('phone', 'Enter a mobile number');
  if (!p.address) at('address', 'Enter the complete address');
  country('addressCountryId', 'Choose the country of the address');
  if (!p.city) at('city', 'Enter the city');
  if (p.kind === 'INDIVIDUAL') {
    if (!p.firstName) at('firstName', 'Enter the first name');
    if (!p.lastName) at('lastName', 'Enter the last name');
    if (p.fullNameAr && !/^[؀-ۿ\s.'-]+$/.test(p.fullNameAr)) at('fullNameAr', 'Use Arabic letters');
    if (!p.dateOfBirth) at('dateOfBirth', 'Enter the date of birth');
    else if (yearsBetween(p.dateOfBirth, lk.today) < 18) at('dateOfBirth', 'Must be 18 or older');
    country('placeOfBirthId', 'Choose the place of birth');
    if (!p.passportNumber) at('passportNumber', 'Enter the passport number');
    country('passportCountryId', 'Choose the country that issued the passport');
    if (!p.passportIssuePlace) at('passportIssuePlace', 'Enter where the passport was issued');
    if (!p.passportIssueDate) at('passportIssueDate', 'Enter the issue date of the passport');
    else if (p.passportIssueDate > lk.today) at('passportIssueDate', 'The issue date cannot be in the future');
    if (!p.passportExpiry) at('passportExpiry', 'Enter the passport expiry date');
    else if (p.passportExpiry <= lk.today) at('passportExpiry', 'The passport has expired');
    else if (p.passportIssueDate && p.passportExpiry <= p.passportIssueDate) at('passportExpiry', 'The expiry date must be after the issue date');
    file('passportFileId', true, 'passport copy');
    file('passportSpecialFileId', !!rules?.passportSpecialPageRequired, 'special page of the passport');
    file('photoFileId', false, 'photo', IMAGE);
    if (rules?.immigrationQuestions !== false) {
      if (p.visitedUae === undefined) at('visitedUae', 'Answer whether this person has visited the UAE');
      if (p.hasResidenceVisa === undefined) at('hasResidenceVisa', 'Answer whether this person holds a UAE residence visa');
      if (p.insideUae === undefined) at('insideUae', 'Answer whether this person is inside the UAE now');
    }
  } else {
    if (!p.corporateName) at('corporateName', 'Enter the company name');
    if (!p.registrationNumber) at('registrationNumber', 'Enter the registration number');
    file('coiFileId', true, 'certificate of incorporation');
  }
}

/** Which step shows a problem with the people: the shareholders step for shareholders, else managers. */
export function peopleStepOf(key: string, people: Person[]): 'shareholders' | 'managers' {
  if (['manager', 'directors', 'ubo'].includes(key) || key.endsWith('throughKey')) return 'managers';
  const m = /^people\.(\d+)\./.exec(key);
  if (m) return people[Number(m[1])]?.roles.includes('SHAREHOLDER') ? 'shareholders' : 'managers';
  return 'shareholders';
}

/** Rules for the people of one step (or all of them when `focus` is undefined). */
export function checkPeople(people: Person[], lk: Lookups, focus?: 'shareholders' | 'managers'): FieldErrors {
  const errors: FieldErrors = {};
  const has = (p: Person, r: PersonRole) => p.roles.includes(r);
  const keys = people.map((p) => p.key);
  if (new Set(keys).size !== keys.length) errors.people = 'Each person needs a unique key';
  const emails = people.map((p) => p.email?.toLowerCase()).filter(Boolean);
  if (new Set(emails).size !== emails.length) errors.people ??= 'Each person needs their own email address';
  const all = !focus;
  const touched = new Set<number>();

  if (all || focus === 'shareholders') {
    const sh = people.filter((p) => has(p, 'SHAREHOLDER'));
    const lf = lk.legalForm;
    if (!sh.length) errors['people'] ??= 'Add at least one shareholder';
    else if (lf?.minShareholders && sh.length < lf.minShareholders) errors['people'] ??= `This company type needs at least ${lf.minShareholders} shareholders`;
    else if (lf?.maxShareholders && sh.length > lf.maxShareholders) errors['people'] ??= `This company type allows at most ${lf.maxShareholders} shareholders`;
    const total = sh.reduce((s, p) => s + (p.sharePercent ?? 0), 0);
    if (sh.length && Math.abs(total - 100) > 0.001) errors['shares'] = `Shares must add up to 100% (now ${Math.round(total * 100) / 100}%)`;
    people.forEach((p, i) => {
      if (!has(p, 'SHAREHOLDER')) return;
      touched.add(i);
      if (!p.sharePercent || p.sharePercent <= 0) errors[`people.${i}.sharePercent`] = 'Enter the share percentage';
      if (p.kind === 'CORPORATE' && lf && lf.corporateShareholders === false) errors[`people.${i}.kind`] = 'This company type does not allow corporate shareholders';
    });
  }
  if (all || focus === 'managers') {
    const m = people.map((p, i) => [p, i] as const).filter(([p]) => has(p, 'MANAGER'));
    if (m.length !== 1) errors['manager'] = 'Choose exactly one manager';
    for (const [p, i] of m) {
      touched.add(i);
      if (p.kind !== 'INDIVIDUAL') errors[`people.${i}.kind`] = 'The manager must be a person, not a company';
    }
    const d = people.map((p, i) => [p, i] as const).filter(([p]) => has(p, 'DIRECTOR'));
    if (!d.length) errors['directors'] = 'Add at least one director';
    for (const [p, i] of d) {
      touched.add(i);
      if (p.kind !== 'INDIVIDUAL') errors[`people.${i}.kind`] = 'Directors must be people, not companies';
    }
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

/** Problem with a proposed company name in English, or null. */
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

/** Problem with a proposed company name in Arabic, or null. */
export function arabicNameProblem(name: string, takenNames?: Set<string>): string | null {
  if (name.length < 3) return 'At least 3 characters';
  if (!/^[؀-ۿ0-9٠-٩ &.,'()-]+$/.test(name)) return 'Use Arabic letters, digits and spaces';
  if (!/[ء-ي]/.test(name)) return 'Include at least one Arabic letter';
  if (takenNames?.has(nameKey(name))) return 'A company with this name already exists';
  return null;
}

/** The company's name in English and Arabic as far as the answers give them. */
export function companyNames(c: NonNullable<ApplicationData['company']>): { name: string; nameAr: string | null; proposed: string[] } {
  if (c.useReservedName) return { name: c.reservedName ?? '', nameAr: null, proposed: c.reservedName ? [c.reservedName] : [] };
  const own = c.translation === 'OWN' ? c.translatedName || null : null;
  if (c.language === 'AR') return { name: own ?? c.names[0] ?? '', nameAr: c.names[0] ?? null, proposed: c.names };
  return { name: c.names[0] ?? '', nameAr: own, proposed: c.names };
}

/** Rules beyond the structure for one step, given the answers so far. */
export function checkStep(step: DataStep, value: unknown, data: ApplicationData, lk: Lookups): FieldErrors {
  const errors: FieldErrors = {};
  const rules = lk.rules;
  switch (step) {
    case 'package': {
      const v = value as NonNullable<ApplicationData['package']>;
      if (rules && !rules.formationTypes.includes(v.formationType)) errors.formationType = 'This formation type is not offered';
      if (!lk.legalForm || !lk.legalForm.active) errors.legalFormId = 'Choose a company type';
      if (!lk.pkg || !lk.pkg.active) errors.packageId = 'Choose one of the packages';
      const quota = lk.pkg?.visaQuota ?? 0;
      if (v.visasRequested > quota) errors.visasRequested = quota ? `Your package includes up to ${quota} visas` : 'Your package does not include visas';
      if (v.visasRequested > 0 && !v.establishmentCard) errors.establishmentCard = 'Visas need an establishment card';
      if (v.addonCodes.some((c) => !lk.addonCodes?.has(c))) errors.addonCodes = 'Choose optional services from the list';
      break;
    }
    case 'activities': {
      const v = value as NonNullable<ApplicationData['activities']>;
      const found = lk.activities ?? [];
      const max = rules?.maxActivities ?? 10;
      if (v.activityIds.length > max) errors.activityIds = `Choose at most ${max} activities`;
      else if (v.activityIds.some((id) => !found.some((a) => a.id === id && a.active))) errors.activityIds = 'Choose activities from the list';
      else if (found.some((a) => a.notOnline)) errors.activityIds = 'Some activities are not available for selection online';
      else if (lk.pkg?.licenceType && found.some((a) => a.licenceType && a.licenceType !== lk.pkg!.licenceType)) errors.activityIds = 'Some activities need a different licence type than your package';
      if (!v.activityIds.includes(v.primaryActivityId)) errors.primaryActivityId = 'The main activity must be one of the chosen activities';
      if (v.method === 'GUIDED' && rules && !rules.guidedActivitySelection) errors.method = 'Search the activity list';
      if (lk.countryIds && v.countryIds.some((id) => !lk.countryIds!.has(id))) errors.countryIds = 'Choose countries from the list';
      break;
    }
    case 'company': {
      const v = value as NonNullable<ApplicationData['company']>;
      if (v.useReservedName) {
        if (rules && !rules.allowReservedName) errors.useReservedName = 'Reserved names cannot be used online';
        if (!v.reservedName) errors.reservedName = 'Enter the reserved name';
        else {
          const p = nameProblem(v.reservedName, lk.takenNames);
          if (p) errors.reservedName = p;
        }
        const f = fileProblem(v.reservationFileId, true, lk, 'name reservation document');
        if (f) errors.reservationFileId = f;
      } else {
        const ar = v.language === 'AR';
        if (!v.language) errors.language = 'Choose the primary language';
        const needed = rules?.preferredNames ?? 1;
        const seen = new Set<string>();
        for (let i = 0; i < Math.max(needed, v.names.length); i++) {
          const n = v.names[i] ?? '';
          if (!n) { if (i < needed) errors[`names.${i}`] = needed > 1 ? `Give ${needed} preferred names` : 'Give a preferred name'; continue; }
          const p = ar ? arabicNameProblem(n, lk.takenNames) : nameProblem(n, lk.takenNames);
          if (p) errors[`names.${i}`] = p;
          else if (seen.has(nameKey(n))) errors[`names.${i}`] = 'Each preferred name must be different';
          seen.add(nameKey(n));
        }
        if (!v.translation) errors.translation = 'Choose how the name is translated';
        else if (rules && !rules.translationMethods.includes(v.translation)) errors.translation = 'This way of translating is not offered';
        else if (v.translation === 'OWN') {
          if (!v.translatedName) errors.translatedName = ar ? 'Enter the name in English' : 'Enter the name in Arabic';
          else {
            const p = ar ? nameProblem(v.translatedName, lk.takenNames) : arabicNameProblem(v.translatedName, lk.takenNames);
            if (p) errors.translatedName = p;
          }
        }
      }
      if (v.shareCapital % v.shareCount !== 0) errors.shareCount = 'Share capital must divide evenly into shares';
      break;
    }
    case 'shareholders':
    case 'managers':
      Object.assign(errors, checkPeople(value as Person[], lk, step));
      break;
    case 'remarks': {
      const v = value as NonNullable<ApplicationData['remarks']>;
      if (v.hasRemarks && !v.text) errors.text = 'Write your remarks';
      break;
    }
    case 'review': {
      if (lk.promoProblem) errors.promoCode = lk.promoProblem;
      break;
    }
    case 'terms':
      break;
  }
  return errors;
}

/** Steps that must be answered (in order) before `step` can be saved. */
export function missingBefore(step: StepKey, completed: string[]): StepKey[] {
  const idx = STEPS.indexOf(step);
  return STEPS.slice(0, idx).filter((s) => s !== 'payment' && !completed.includes(s));
}

/** Every file id the application refers to (people documents and the name reservation). */
export function fileIdsOf(data: ApplicationData): string[] {
  return [
    ...(data.people ?? []).flatMap((p) => [p.passportFileId, p.passportSpecialFileId, p.photoFileId, p.coiFileId]),
    data.company?.reservationFileId,
  ].filter((x): x is string => !!x);
}

/** Every country the application refers to. */
export function countryIdsOf(data: ApplicationData): string[] {
  return unique([
    ...(data.people ?? []).flatMap((p) => [p.countryId, p.placeOfBirthId, p.addressCountryId, p.passportCountryId]),
    ...(data.activities?.countryIds ?? []),
  ].filter((x): x is string => !!x));
}

/**
 * Applications saved by the earlier 14-step wizard: their answers are moved into the nine steps. Steps whose
 * new questions were never asked (remarks, the extra passport details ...) are left for the customer to answer.
 */
export function upgradeData(raw: Record<string, unknown>, type: string, completed: string[]): { data: ApplicationData; completed: string[] } | null {
  const old = raw as {
    package?: { packageId?: string; legalFormId?: string }; activities?: { activityIds?: string[]; primaryActivityId?: string; method?: string };
    company?: { names?: string[]; nameAr?: string; legalFormId?: string; shareCapital?: number; shareCount?: number; useReservedName?: boolean };
    visas?: { visasRequested?: number }; immigration?: { establishmentCard?: boolean }; office?: { officeType?: string; email?: string; phone?: string; address?: string };
    business?: Record<string, unknown>; addons?: { codes?: string[] }; review?: { promoCode?: string; declaration?: boolean }; people?: Person[];
  };
  const isOld = 'office' in old || 'visas' in old || 'immigration' in old || 'business' in old || 'addons' in old || (!!old.company && old.company.useReservedName === undefined);
  if (!isOld) return null;
  const data: Record<string, unknown> = { people: old.people };
  const done = new Set<string>();
  const was = (s: string) => completed.includes(s);
  if (old.package?.packageId) {
    data.package = { formationType: type, legalFormId: old.company?.legalFormId, packageId: old.package.packageId, visasRequested: old.visas?.visasRequested ?? 0, establishmentCard: old.immigration?.establishmentCard ?? false, addonCodes: old.addons?.codes ?? [] };
    if (was('package') && was('company') && was('visas') && was('immigration')) done.add('package');
  }
  if (old.activities) {
    data.activities = { method: 'SEARCH', activityIds: old.activities.activityIds, primaryActivityId: old.activities.primaryActivityId, ...(old.business ?? {}) };
    if (was('activities') && was('business')) done.add('activities');
  }
  if (old.company) {
    data.company = {
      useReservedName: false, language: 'EN', names: old.company.names ?? [], translation: old.company.nameAr ? 'OWN' : 'DIRECT', translatedName: old.company.nameAr,
      shareCapital: old.company.shareCapital, shareCount: old.company.shareCount, ...(old.office ?? {}),
    };
    if (was('company') && was('office')) done.add('company');
  }
  if (old.review?.declaration) data.terms = { accepted: true };
  if (old.review?.promoCode) data.review = { promoCode: old.review.promoCode };
  return { data: data as ApplicationData, completed: STEPS.filter((s) => done.has(s)) };
}
