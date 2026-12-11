import { checkPeople, checkStep, Lookups, missingBefore, nameProblem, parseStep, Person } from './steps';

const C = '11111111-1111-4111-8111-111111111111';
const F = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const lk = (extra: Partial<Lookups> = {}): Lookups => ({
  today: '2027-01-10', countryIds: new Set([C]),
  files: new Map([[F(1), { mimeType: 'application/pdf' }], [F(2), { mimeType: 'image/jpeg' }], [F(3), { mimeType: 'application/pdf' }]]),
  legalForm: { id: 'lf', active: true, minShareholders: 1, maxShareholders: 5, corporateShareholders: true }, ...extra,
});
const person = (over: Partial<Person> = {}): Person => ({
  key: 'p1aa', kind: 'INDIVIDUAL', roles: ['SHAREHOLDER', 'MANAGER', 'DIRECTOR', 'UBO'], firstName: 'Layla', lastName: 'Haddad', countryId: C,
  dateOfBirth: '1990-05-01', passportNumber: 'N1234567', passportExpiry: '2030-01-01', email: 'layla@example.com', sharePercent: 100, passportFileId: F(1), ...over,
});

describe('formation steps', () => {
  it('reports structural errors by field path', () => {
    const r = parseStep('company', { names: ['Acme'], legalFormId: 'nope', shareCapital: 500, shareCount: 1 });
    expect(r.value).toBeUndefined();
    expect(Object.keys(r.errors)).toEqual(expect.arrayContaining(['legalFormId', 'shareCapital']));
  });

  it('accepts a sole shareholder who is also manager, director and beneficial owner', () => {
    expect(checkPeople([person()], lk())).toEqual({});
  });

  it('needs shares to add up to 100%', () => {
    const e = checkPeople([person({ sharePercent: 60 }), person({ key: 'p2bb', roles: ['SHAREHOLDER'], sharePercent: 30, passportFileId: F(3) })], lk(), 'shareholders');
    expect(e.shares).toMatch(/100%/);
  });

  it('respects the company type limits and corporate shareholder rule', () => {
    const corp = person({ key: 'c1cc', kind: 'CORPORATE', roles: ['SHAREHOLDER'], corporateName: 'Parent Ltd', registrationNumber: 'R1', coiFileId: F(3), sharePercent: 50, firstName: undefined, lastName: undefined });
    const e = checkPeople([person({ sharePercent: 50 }), corp], lk({ legalForm: { id: 'lf', active: true, maxShareholders: 1, corporateShareholders: false } }), 'shareholders');
    expect(e.people).toMatch(/at most 1/);
    expect(e['people.1.kind']).toMatch(/corporate/);
  });

  it('requires a beneficial owner behind each corporate shareholder and for 25%+ individuals', () => {
    const corp = person({ key: 'c1cc', kind: 'CORPORATE', roles: ['SHAREHOLDER'], corporateName: 'Parent Ltd', registrationNumber: 'R1', coiFileId: F(3), sharePercent: 70 });
    const ind = person({ roles: ['SHAREHOLDER', 'MANAGER', 'DIRECTOR'], sharePercent: 30 });
    const e = checkPeople([ind, corp], lk(), 'ubo');
    expect(e['people.0.roles']).toMatch(/25%/);
    expect(e.ubo).toMatch(/at least one/);
    const noneBehindCorp = checkPeople([{ ...ind, roles: [...ind.roles, 'UBO'] }, corp], lk(), 'ubo');
    expect(noneBehindCorp.ubo).toMatch(/Parent Ltd/);
    const ok = checkPeople([{ ...ind, roles: [...ind.roles, 'UBO'] }, corp, person({ key: 'u1dd', roles: ['UBO'], throughKey: 'c1cc', sharePercent: undefined, passportFileId: F(3) })], lk(), 'ubo');
    expect(ok).toEqual({});
  });

  it('checks KYC details: age, passport expiry and documents', () => {
    const e = checkPeople([person({ dateOfBirth: '2015-01-01', passportExpiry: '2026-01-01', passportFileId: undefined, photoFileId: F(1) })], lk(), 'manager');
    expect(e['people.0.dateOfBirth']).toMatch(/18/);
    expect(e['people.0.passportExpiry']).toMatch(/expired/);
    expect(e['people.0.passportFileId']).toMatch(/passport/);
    expect(e['people.0.photoFileId']).toMatch(/image/);
  });

  it('needs exactly one manager, and directors who are people', () => {
    expect(checkPeople([person({ roles: ['SHAREHOLDER', 'DIRECTOR', 'UBO'] })], lk(), 'manager').manager).toMatch(/exactly one/);
    expect(checkPeople([person({ roles: ['SHAREHOLDER', 'MANAGER', 'UBO'] })], lk(), 'directors').directors).toMatch(/at least one/);
  });

  it('checks company names: format, restricted words, taken names and duplicates', () => {
    expect(nameProblem('Al Noor Bank', undefined)).toMatch(/bank/);
    expect(nameProblem('Ab', undefined)).toMatch(/3 characters/);
    expect(nameProblem('Acme Trading', new Set(['acme trading']))).toMatch(/already exists/);
    expect(nameProblem('Bankside Studio', undefined)).toBeNull();
    const e = checkStep('company', { names: ['Acme', 'acme'], legalFormId: 'lf', shareCapital: 1000, shareCount: 3 }, {}, lk());
    expect(e['names.1']).toMatch(/different/);
    expect(e.shareCount).toMatch(/divide/);
  });

  it('caps visas at the package quota and needs an establishment card for visas', () => {
    expect(checkStep('visas', { visasRequested: 2 }, {}, lk({ pkg: { id: 'p', active: true, visaQuota: 1 } })).visasRequested).toMatch(/up to 1/);
    expect(checkStep('immigration', { establishmentCard: false }, { visas: { visasRequested: 1 } }, lk()).establishmentCard).toBeDefined();
  });

  it('keeps activities to the package licence type', () => {
    const e = checkStep('activities', { activityIds: ['a1'], primaryActivityId: 'a1' }, {}, lk({ pkg: { id: 'p', active: true, visaQuota: 0, licenceType: 'COMMERCIAL' }, activities: [{ id: 'a1', active: true, licenceType: 'PROFESSIONAL' }] }));
    expect(e.activityIds).toMatch(/licence type/);
  });

  it('asks for earlier steps first', () => {
    expect(missingBefore('company', ['package'])).toEqual(['activities']);
    expect(missingBefore('review', ['package', 'activities', 'company', 'visas', 'immigration', 'office', 'shareholders', 'manager', 'directors', 'ubo', 'business', 'addons'])).toEqual([]);
  });
});
