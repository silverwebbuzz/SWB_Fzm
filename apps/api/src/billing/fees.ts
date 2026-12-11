/**
 * Pricing for invoices. Every amount is in fils (1 AED = 100 fils) so totals never drift.
 * Prices in the masters are in AED and exclude VAT; `vatable` lines carry VAT at the tenant's rate.
 */

export interface QuoteLine {
  code: string;
  description: string;
  quantity: number;
  /** fils */
  unitAmount: number;
  /** fils: quantity × unitAmount */
  amount: number;
  vatable: boolean;
}

export interface Quote {
  lines: QuoteLine[];
  subtotal: number;
  discount: number;
  vatRate: number;
  vatAmount: number;
  total: number;
  promoCode: string | null;
  /** Why a promo code was not applied, if one was given. */
  promoError: string | null;
}

export interface FeeItem {
  code: string;
  name: string;
  /** AED */
  amount: number;
  vatable: boolean;
}

export interface Promo {
  code: string;
  discountType: 'PERCENT' | 'AMOUNT';
  /** Percent (0-100) or AED. */
  value: number;
}

export const toFils = (aed: number) => Math.round(aed * 100);
export const toAed = (fils: number) => Math.round(fils) / 100;

export function line(code: string, description: string, unitAed: number, vatable: boolean, quantity = 1): QuoteLine {
  const unitAmount = toFils(unitAed);
  return { code, description, quantity, unitAmount, amount: unitAmount * quantity, vatable };
}

/**
 * Totals for a set of lines. The discount is taken off the subtotal (never below zero) and spread over the
 * lines in proportion to their amounts, so VAT is charged on the discounted vatable amount.
 */
export function totals(lines: QuoteLine[], vatRatePercent: number, promo?: Promo | null, promoError: string | null = null): Quote {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  let discount = 0;
  if (promo && subtotal > 0) {
    discount = promo.discountType === 'PERCENT' ? Math.round((subtotal * Math.min(Math.max(promo.value, 0), 100)) / 100) : toFils(Math.max(promo.value, 0));
    discount = Math.min(discount, subtotal);
  }
  const vatableBase = lines.filter((l) => l.vatable).reduce((s, l) => s + l.amount, 0);
  const discountedVatable = subtotal > 0 ? vatableBase - (discount * vatableBase) / subtotal : 0;
  const vatAmount = Math.round((discountedVatable * vatRatePercent) / 100);
  return {
    lines, subtotal, discount, vatRate: vatRatePercent, vatAmount, total: subtotal - discount + vatAmount,
    promoCode: promo && discount > 0 ? promo.code : null, promoError,
  };
}

/** Whether a promo code (a "promo_code" master item) can be used today. */
export function promoProblem(
  item: { active: boolean; attributes: { validFrom?: string; validTo?: string; maxUses?: number } } | null,
  today: string,
  usedCount: number,
): string | null {
  if (!item || !item.active) return 'This promo code is not valid';
  const a = item.attributes;
  if (a.validFrom && today < a.validFrom) return 'This promo code is not valid yet';
  if (a.validTo && today > a.validTo) return 'This promo code has expired';
  if (a.maxUses && usedCount >= a.maxUses) return 'This promo code has been fully used';
  return null;
}

export interface FormationPricingInput {
  type: 'STANDARD' | 'FAWRI' | 'REDOMICILIATION';
  pkg: { name: string; price: number; includedActivities: number } | null;
  activityCount: number;
  establishmentCard: boolean;
  /** Formation fees by code (REGISTRATION, EXTRA_ACTIVITY, IMMIGRATION_CARD, FAWRI, REDOMICILIATION). Missing codes add no line. */
  fees: Record<string, FeeItem | undefined>;
  addons: FeeItem[];
}

/** The lines of a company formation invoice. */
export function formationLines(i: FormationPricingInput): QuoteLine[] {
  const out: QuoteLine[] = [];
  const fee = (code: string, qty = 1) => {
    const f = i.fees[code];
    if (f && qty > 0) out.push(line(f.code, f.name, f.amount, f.vatable, qty));
  };
  if (i.pkg) out.push(line('PACKAGE', `Licence package: ${i.pkg.name}`, i.pkg.price, true));
  fee('REGISTRATION');
  if (i.type === 'FAWRI') fee('FAWRI');
  if (i.type === 'REDOMICILIATION') fee('REDOMICILIATION');
  if (i.pkg) fee('EXTRA_ACTIVITY', Math.max(0, i.activityCount - i.pkg.includedActivities));
  if (i.establishmentCard) fee('IMMIGRATION_CARD');
  for (const a of i.addons) out.push(line(a.code, a.name, a.amount, a.vatable));
  return out;
}
