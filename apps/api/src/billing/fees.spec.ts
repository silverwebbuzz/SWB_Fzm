import { formationLines, line, promoProblem, totals } from './fees';

const fees = {
  REGISTRATION: { code: 'REGISTRATION', name: 'Registration', amount: 1000, vatable: true },
  EXTRA_ACTIVITY: { code: 'EXTRA_ACTIVITY', name: 'Extra activity', amount: 1000, vatable: true },
  IMMIGRATION_CARD: { code: 'IMMIGRATION_CARD', name: 'Immigration card', amount: 2000, vatable: false },
  FAWRI: { code: 'FAWRI', name: 'Fawri', amount: 2500, vatable: true },
};

describe('fees', () => {
  it('works in fils and adds VAT only on vatable lines', () => {
    const q = totals([line('A', 'Package', 12500, true), line('B', 'Card', 2000, false)], 5);
    expect(q.subtotal).toBe(1_450_000);
    expect(q.vatAmount).toBe(62_500);
    expect(q.total).toBe(1_512_500);
  });

  it('spreads a discount so VAT is charged on the discounted amount', () => {
    const q = totals([line('A', 'Package', 10000, true), line('B', 'Card', 10000, false)], 5, { code: 'HALF', discountType: 'PERCENT', value: 50 });
    expect(q.discount).toBe(1_000_000);
    // vatable 10,000 AED less half the discount share (5,000) = 5,000 AED → 250 AED VAT
    expect(q.vatAmount).toBe(25_000);
    expect(q.total).toBe(1_025_000);
    expect(q.promoCode).toBe('HALF');
  });

  it('never discounts below zero', () => {
    const q = totals([line('A', 'Small', 100, true)], 5, { code: 'BIG', discountType: 'AMOUNT', value: 500 });
    expect(q.discount).toBe(10_000);
    expect(q.total).toBe(0);
  });

  it('builds formation lines: package, registration, fast track, extra activities, card and add-ons', () => {
    const lines = formationLines({
      type: 'FAWRI', pkg: { name: 'Flexi', price: 12500, includedActivities: 3 }, activityCount: 5, establishmentCard: true, fees,
      addons: [{ code: 'VAT_REG', name: 'VAT registration', amount: 1250, vatable: true }],
    });
    expect(lines.map((l) => [l.code, l.quantity, l.amount])).toEqual([
      ['PACKAGE', 1, 1_250_000], ['REGISTRATION', 1, 100_000], ['FAWRI', 1, 250_000], ['EXTRA_ACTIVITY', 2, 200_000], ['IMMIGRATION_CARD', 1, 200_000], ['VAT_REG', 1, 125_000],
    ]);
  });

  it('adds no extra-activity line within the package allowance', () => {
    const lines = formationLines({ type: 'STANDARD', pkg: { name: 'P', price: 1, includedActivities: 3 }, activityCount: 3, establishmentCard: false, fees, addons: [] });
    expect(lines.some((l) => l.code === 'EXTRA_ACTIVITY' || l.code === 'FAWRI' || l.code === 'IMMIGRATION_CARD')).toBe(false);
  });

  it('checks promo code dates, status and uses', () => {
    const item = (a: object, active = true) => ({ active, attributes: a });
    expect(promoProblem(null, '2027-01-10', 0)).toMatch(/not valid/);
    expect(promoProblem(item({}, false), '2027-01-10', 0)).toMatch(/not valid/);
    expect(promoProblem(item({ validFrom: '2027-02-01' }), '2027-01-10', 0)).toMatch(/not valid yet/);
    expect(promoProblem(item({ validTo: '2027-01-01' }), '2027-01-10', 0)).toMatch(/expired/);
    expect(promoProblem(item({ maxUses: 2 }), '2027-01-10', 2)).toMatch(/fully used/);
    expect(promoProblem(item({ maxUses: 2, validTo: '2027-12-31' }), '2027-01-10', 1)).toBeNull();
  });
});
