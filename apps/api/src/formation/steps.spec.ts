import { arabicNameProblem, checkPeople, checkStep, companyNames, FormationRules, Lookups, missingBefore, nameProblem, parseStep, Person, upgradeData } from './steps';

const C = '11111111-1111-4111-8111-111111111111';
const F = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const RULES: FormationRules = { formationTypes: ['STANDARD', 'FAWRI'], preferredNames: 3, allowReservedName: true, translationMethods: ['DIRECT', 'PHONETIC', 'OWN'], maxActivities: 10, guidedActivitySelection: true, passportSpecialPageRequired: false, immigrationQuestions: true };
const lk = (extra: Partial<Lookups> = {}): Lookups => ({
  today: '2027-01-10', countryIds: new Set([C]), rules: RULES,
  files: new Map([[F(1), { mimeType: 'application/pdf' }], [F(2), { mimeType: 'image/jpeg' }], [F(3), { mimeType: 'application/pdf' }]]),
  legalForm: { id: 'lf', active: true, minShareholders: 1, maxShareholders: 5, corporateShareholders: true }, ...extra,
});
const person = (over: Partial<Person> = {}): Person => ({
  key: 'p1aa', kind: 'INDIVIDUAL', roles: ['SHAREHOLDER', 'MANAGER', 'DIRECTOR', 'UBO'], firstName: 'Layla', lastName: 'Haddad', countryId: C,
  dateOfBirth: '1990-05-01', passportNumber: 'N1234567', passportExpiry: '2030-01-01', email: 'layla@example.com', sharePercent: 100, passportFileId: F(1),
  phone: '+971 50 111 2222', placeOfBirthId: C, passportCountryId: C, passportIssuePlace: 'Beirut', passportIssueDate: '2020-01-01', address: '12 Palm Street', addressCountryId: C, city: 'Dubai',
  visitedUae: true, hasResidenceVisa: false, insideUae: false, ...over,
});

describe('formation steps', () => {
  it('reports structural errors by field path', () => {
    const r = parseStep('package', { formationType: 'STANDARD', legalFormId: 'nope', packageId: C, visasRequested: -1, establishmentCard: false, addonCodes: [] });
    expect(r.value).toBeUndefined();
    expect(Object.keys(r.errors)).toEqual(expect.arrayContaining(['legalFormId', 'visasRequested']));
  });

  it('accepts a sole shareholder who is also manager, director and beneficial owner', () => {
    expect(checkPeople([person()], lk())).toEqual({});
  });

  it('needs shares to add up to 100%', () => {
    const e = checkPeople([person({ sharePercent: 60 }), person({ key: 'p2bb', roles: ['SHAREHOLDER'], sharePercent: 30, passportFileId: F(3) })], lk(), 'shareholders');
    expect(e.shares).toMatch(/100%/);
  });

  it('respects the company type limits and corporate shareholder rule', () => {
    const corp = person({ key: 'c1cc', kind: 'CORPORATE', roles: ['SHAREHOLDER'], corporateName: 'Parent Ltd', registrationNumber: 'R1', coiFileId: F(3), sharePercent: 50, firstName: undefined, lastName: undefined, email: 'parent@example.com' });
    const e = checkPeople([person({ sharePercent: 50 }), corp], lk({ legalForm: { id: 'lf', active: true, maxShareholders: 1, corporateShareholders: false } }), 'shareholders');
    expect(e.people).toMatch(/at most 1/);
    expect(e['people.1.kind']).toMatch(/corporate/);
  });

  it('requires a beneficial owner behind each corporate shareholder and for 25%+ individuals', () => {
    const corp = person({ key: 'c1cc', kind: 'CORPORATE', roles: ['SHAREHOLDER'], corporateName: 'Parent Ltd', registrationNumber: 'R1', coiFileId: F(3), sharePercent: 70, email: 'parent@example.com' });
    const ind = person({ roles: ['SHAREHOLDER', 'MANAGER', 'DIRECTOR'], sharePercent: 30 });
    const e = checkPeople([ind, corp], lk(), 'managers');
    expect(e['people.0.roles']).toMatch(/25%/);
    expect(e.ubo).toMatch(/at least one/);
    const noneBehindCorp = checkPeople([{ ...ind, roles: [...ind.roles, 'UBO'] }, corp], lk(), 'managers');
    expect(noneBehindCorp.ubo).toMatch(/Parent Ltd/);
    const ok = checkPeople([{ ...ind, roles: [...ind.roles, 'UBO'] }, corp, person({ key: 'u1dd', roles: ['UBO'], throughKey: 'c1cc', sharePercent: undefined, passportFileId: F(3), email: 'owner@example.com' })], lk(), 'managers');
    expect(ok).toEqual({});
  });

  it('checks KYC details: age, passport expiry and documents', () => {
    const e = checkPeople([person({ dateOfBirth: '2015-01-01', passportExpiry: '2026-01-01', passportFileId: undefined, photoFileId: F(1) })], lk(), 'managers');
    expect(e['people.0.dateOfBirth']).toMatch(/18/);
    expect(e['people.0.passportExpiry']).toMatch(/expired/);
    expect(e['people.0.passportFileId']).toMatch(/passport/);
    expect(e['people.0.photoFileId']).toMatch(/image/);
  });

  it('asks the immigration questions and the passport special page when the rules say so', () => {
    const p = person({ visitedUae: undefined, passportSpecialFileId: undefined });
    expect(checkPeople([p], lk(), 'managers')['people.0.visitedUae']).toBeDefined();
    expect(checkPeople([p], lk({ rules: { ...RULES, immigrationQuestions: false } }), 'managers')['people.0.visitedUae']).toBeUndefined();
    expect(checkPeople([p], lk({ rules: { ...RULES, passportSpecialPageRequired: true } }), 'managers')['people.0.passportSpecialFileId']).toMatch(/special page/);
  });

  it('needs exactly one manager, and directors who are people', () => {
    expect(checkPeople([person({ roles: ['SHAREHOLDER', 'DIRECTOR', 'UBO'] })], lk(), 'managers').manager).toMatch(/exactly one/);
    expect(checkPeople([person({ roles: ['SHAREHOLDER', 'MANAGER', 'UBO'] })], lk(), 'managers').directors).toMatch(/at least one/);
  });

  const company = (over: Record<string, unknown> = {}) => ({ useReservedName: false, language: 'EN', names: ['Acme Studio', 'Acme Works', 'Acme Lab'], translation: 'DIRECT', shareCapital: 1000, shareCount: 10, officeType: 'FLEXI_DESK', email: 'a@b.co', phone: '+971501112222', ...over });

  it('checks company names: format, restricted words, taken names and duplicates', () => {
    expect(nameProblem('Al Noor Bank', undefined)).toMatch(/bank/);
    expect(nameProblem('Ab', undefined)).toMatch(/3 characters/);
    expect(nameProblem('Acme Trading', new Set(['acme trading']))).toMatch(/already exists/);
    expect(nameProblem('Bankside Studio', undefined)).toBeNull();
    expect(arabicNameProblem('Acme', undefined)).toMatch(/Arabic/);
    expect(arabicNameProblem('النور للتجارة', undefined)).toBeNull();
    const e = checkStep('company', company({ names: ['Acme', 'acme'], shareCount: 3 }), {}, lk());
    expect(e['names.1']).toMatch(/different/);
    expect(e['names.2']).toMatch(/3 preferred names/);
    expect(e.shareCount).toMatch(/divide/);
  });

  it('asks for the translation, a reserved name with its document, and only offered options', () => {
    expect(checkStep('company', company({ translation: 'OWN' }), {}, lk()).translatedName).toMatch(/Arabic/);
    expect(checkStep('company', company({ translation: 'OWN', translatedName: 'أكمي ستوديو' }), {}, lk())).toEqual({});
    expect(checkStep('company', company({ translation: 'PHONETIC' }), {}, lk({ rules: { ...RULES, translationMethods: ['DIRECT'] } })).translation).toMatch(/not offered/);
    const reserved = checkStep('company', company({ useReservedName: true, reservedName: 'Gold Mine Studio' }), {}, lk());
    expect(reserved.reservationFileId).toMatch(/reservation document/);
    expect(checkStep('company', company({ useReservedName: true, reservedName: 'Gold Mine Studio', reservationFileId: F(1) }), {}, lk({ rules: { ...RULES, allowReservedName: false } })).useReservedName).toBeDefined();
    expect(companyNames(company({ language: 'AR', names: ['النور'], translation: 'OWN', translatedName: 'Al Noor' }) as never)).toEqual({ name: 'Al Noor', nameAr: 'النور', proposed: ['النور'] });
  });

  it('caps visas at the package quota and needs an establishment card for visas', () => {
    const pkg = { formationType: 'STANDARD', legalFormId: 'lf', packageId: 'p', visasRequested: 2, establishmentCard: false, addonCodes: [] };
    const e = checkStep('package', pkg, {}, lk({ pkg: { id: 'p', active: true, visaQuota: 1 } }));
    expect(e.visasRequested).toMatch(/up to 1/);
    expect(e.establishmentCard).toBeDefined();
    expect(checkStep('package', { ...pkg, formationType: 'REDOMICILIATION', visasRequested: 0 }, {}, lk({ pkg: { id: 'p', active: true, visaQuota: 1 } })).formationType).toMatch(/not offered/);
  });

  it('keeps activities to the package licence type', () => {
    const act = { method: 'SEARCH', activityIds: ['a1'], primaryActivityId: 'a1', description: 'x'.repeat(40), turnover: 'UP_TO_500K', sourceOfFunds: 'OTHER', countryIds: [C] };
    const e = checkStep('activities', act, {}, lk({ pkg: { id: 'p', active: true, visaQuota: 0, licenceType: 'COMMERCIAL' }, activities: [{ id: 'a1', active: true, licenceType: 'PROFESSIONAL' }] }));
    expect(e.activityIds).toMatch(/licence type/);
    expect(checkStep('activities', act, {}, lk({ activities: [{ id: 'a1', active: true, notOnline: true }] })).activityIds).toMatch(/not available/);
  });

  it('asks for earlier steps first', () => {
    expect(missingBefore('company', ['package'])).toEqual(['activities']);
    expect(missingBefore('review', ['package', 'activities', 'company', 'shareholders', 'managers', 'remarks', 'terms'])).toEqual([]);
  });

  it('moves answers of the earlier 14-step wizard into the nine steps', () => {
    const up = upgradeData({
      package: { packageId: 'p' }, activities: { activityIds: ['a1'], primaryActivityId: 'a1' }, company: { names: ['Acme Studio'], nameAr: 'أكمي', legalFormId: 'lf', shareCapital: 1000, shareCount: 10 },
      visas: { visasRequested: 1 }, immigration: { establishmentCard: true }, office: { officeType: 'FLEXI_DESK', email: 'a@b.co', phone: '+971501112222' }, business: { description: 'd' }, review: { declaration: true },
    }, 'STANDARD', ['package', 'activities', 'company', 'visas', 'immigration', 'office', 'business']);
    expect(up?.data.package).toMatchObject({ legalFormId: 'lf', visasRequested: 1, establishmentCard: true });
    expect(up?.data.company).toMatchObject({ translation: 'OWN', translatedName: 'أكمي', officeType: 'FLEXI_DESK' });
    expect(up?.data.terms).toEqual({ accepted: true });
    expect(up?.completed).toEqual(['package', 'activities', 'company']);
    expect(upgradeData({ package: { formationType: 'STANDARD' } }, 'STANDARD', [])).toBeNull();
  });
});
