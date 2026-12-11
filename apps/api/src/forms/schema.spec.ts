import { formSchemaSchema, validateSubmission, FormSchema } from './schema';

const schema: FormSchema = {
  sections: [
    {
      key: 'main', title: 'Main',
      fields: [
        { key: 'company', type: 'text', label: 'Company', required: true, validation: { maxLength: 20 } },
        { key: 'kind', type: 'radio', label: 'Kind', required: true, options: [{ value: 'new', label: 'New' }, { value: 'renew', label: 'Renew' }] },
        { key: 'oldLicence', type: 'text', label: 'Old licence', required: true, visibleIf: { field: 'kind', equals: ['renew'] }, validation: { pattern: '[0-9]{6}', patternMessage: 'Six digits' } },
        { key: 'staff', type: 'number', label: 'Staff', validation: { min: 1, max: 50 } },
        { key: 'start', type: 'date', label: 'Start', validation: { minDate: 'today' } },
        { key: 'country', type: 'master', label: 'Country', masterType: 'country' },
        { key: 'note', type: 'info', label: 'Read this' },
      ],
    },
  ],
};
const today = '2027-01-04';

describe('validateSubmission', () => {
  it('accepts valid data and drops fields hidden by visibleIf', () => {
    const r = validateSubmission(schema, { company: ' Acme ', kind: 'new', oldLicence: 'x', staff: '5', start: '2027-02-01', country: '6a3f1f2e-1b2c-4d5e-8f90-123456789abc', extra: 1 }, { draft: false, today });
    expect(r.errors).toEqual({});
    expect(r.value).toEqual({ company: 'Acme', kind: 'new', staff: 5, start: '2027-02-01', country: '6a3f1f2e-1b2c-4d5e-8f90-123456789abc' });
  });
  it('requires conditional fields when they are shown', () => {
    const r = validateSubmission(schema, { company: 'Acme', kind: 'renew', oldLicence: '12ab' }, { draft: false, today });
    expect(r.errors).toEqual({ oldLicence: 'Six digits' });
  });
  it('reports each failing rule', () => {
    const r = validateSubmission(schema, { company: 'x'.repeat(21), staff: 99, start: '2026-12-31', country: 'nope' }, { draft: false, today });
    expect(Object.keys(r.errors).sort()).toEqual(['company', 'country', 'kind', 'staff', 'start']);
  });
  it('skips required checks for drafts', () => {
    expect(validateSubmission(schema, {}, { draft: true, today }).errors).toEqual({});
  });
});

describe('formSchemaSchema', () => {
  it('rejects duplicate keys and forward visibleIf references', () => {
    const bad = { sections: [{ key: 'a', title: 'A', fields: [
      { key: 'x', type: 'text', label: 'X', visibleIf: { field: 'y', equals: ['1'] } },
      { key: 'y', type: 'text', label: 'Y' },
      { key: 'y', type: 'text', label: 'Y2' },
    ] }] };
    const r = formSchemaSchema.safeParse(bad);
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.message).join(' ')).toMatch(/unique.*|earlier/);
  });
});
