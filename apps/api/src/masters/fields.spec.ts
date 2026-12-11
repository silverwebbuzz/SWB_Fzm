import { parseCsv, toCsv } from './csv';
import { masterFieldsSchema, MasterField, validateAttributes } from './fields';

const fields: MasterField[] = [
  { key: 'price', label: 'Price', type: 'money', required: true, min: 0 },
  { key: 'visas', label: 'Visas', type: 'number', max: 10 },
  { key: 'office', label: 'Office', type: 'boolean' },
  { key: 'from', label: 'From', type: 'date' },
  { key: 'kind', label: 'Kind', type: 'select', options: [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }] },
];

describe('validateAttributes', () => {
  it('normalises text input from CSV', () => {
    const r = validateAttributes(fields, { price: '1,250.555', visas: '3', office: 'yes', from: '2027-01-04', kind: 'B', junk: 'x' });
    expect(r.errors).toEqual([]);
    expect(r.value).toEqual({ price: 1250.56, visas: 3, office: true, from: '2027-01-04', kind: 'B' });
  });
  it('reports every problem', () => {
    const r = validateAttributes(fields, { visas: 11, office: 'maybe', from: '04/01/2027', kind: 'C' });
    expect(r.errors).toHaveLength(5);
  });
});

describe('masterFieldsSchema', () => {
  it('rejects reserved and duplicate keys and incomplete fields', () => {
    expect(masterFieldsSchema.safeParse([{ key: 'code', label: 'x', type: 'text' }]).success).toBe(false);
    expect(masterFieldsSchema.safeParse([{ key: 'a', label: 'x', type: 'text' }, { key: 'a', label: 'y', type: 'text' }]).success).toBe(false);
    expect(masterFieldsSchema.safeParse([{ key: 'a', label: 'x', type: 'select' }]).success).toBe(false);
    expect(masterFieldsSchema.safeParse([{ key: 'a', label: 'x', type: 'reference', refType: 'country' }]).success).toBe(true);
  });
});

describe('csv', () => {
  it('round-trips quotes, commas and new lines', () => {
    const rows = [['code', 'name'], ['A1', 'Trading, general'], ['B2', 'He said "hi"\nbye']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
  it('neutralises formulas on export', () => {
    expect(toCsv([['=1+1']])).toContain("'=1+1");
  });
});
