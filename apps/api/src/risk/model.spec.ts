import { defaultRiskConfig, maxLevel, riskConfigSchema, scoreRisk } from './model';

describe('risk scoring', () => {
  const cfg = defaultRiskConfig('COMPANY');

  it('default configs are valid', () => {
    expect(riskConfigSchema.safeParse(cfg).success).toBe(true);
    expect(riskConfigSchema.safeParse(defaultRiskConfig('VISA')).success).toBe(true);
  });

  it('weights the levels of the factors that were given', () => {
    // country LOW (10 × 30), activity MEDIUM (50 × 40) → (300 + 2000) / 70 = 32.9
    const r = scoreRisk(cfg, { country: 'LOW', activity: 'MEDIUM' });
    expect(r.score).toBe(33);
    expect(r.category.key).toBe('LOW');
    expect(r.breakdown.filter((b) => b.counted).map((b) => b.factor)).toEqual(['country', 'activity']);
  });

  it('puts any high factor in the top category when configured', () => {
    const r = scoreRisk(cfg, { country: 'LOW', activity: 'LOW', legal_form: 'LOW', screening: 'HIGH' });
    expect(r.score).toBe(28);
    expect(r.category.key).toBe('HIGH');
    expect(r.forced).toBe(true);
    expect(scoreRisk({ ...cfg, highFactorForcesTop: false }, { country: 'LOW', activity: 'LOW', legal_form: 'LOW', screening: 'HIGH' }).category.key).toBe('LOW');
  });

  it('treats unrated items per the setting', () => {
    expect(scoreRisk(cfg, { country: null, activity: 'HIGH' }).breakdown[0].counted).toBe(false);
    const r = scoreRisk({ ...cfg, unrated: 'MEDIUM' }, { country: null });
    expect(r.breakdown[0]).toMatchObject({ level: 'MEDIUM', counted: true });
    expect(r.score).toBe(50);
  });

  it('rejects broken configs', () => {
    const bad = { ...cfg, categories: [{ ...cfg.categories[0], upTo: 80 }, { ...cfg.categories[1], upTo: 60 }] };
    const r = riskConfigSchema.safeParse(bad);
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.message)).toEqual(expect.arrayContaining(['Category limits must go up from one category to the next', 'The last category must go up to 100']));
  });

  it('takes the highest level', () => {
    expect(maxLevel(['LOW', 'HIGH', 'MEDIUM'])).toBe('HIGH');
    expect(maxLevel([null, undefined])).toBeNull();
  });
});
