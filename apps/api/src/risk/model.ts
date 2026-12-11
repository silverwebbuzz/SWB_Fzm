import { z } from 'zod';

/**
 * Risk scoring (M14 configuration). Each factor resolves to a level (LOW, MEDIUM, HIGH) from master data
 * or a screening result; levels turn into points, points are weighted into a 0-100 score, and the score
 * falls into a category that decides the action (standard review, enhanced due diligence ...).
 */
export const RISK_SUBJECTS = ['COMPANY', 'VISA'] as const;
export type RiskSubject = (typeof RISK_SUBJECTS)[number];

export const LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type Level = (typeof LEVELS)[number];

export const ACTIONS = ['STANDARD', 'EDD', 'SECURITY_APPROVAL', 'REJECT'] as const;

/** Where each factor's level comes from. */
export const FACTORS: Record<RiskSubject, { key: string; label: string; source: string }[]> = {
  COMPANY: [
    { key: 'country', label: 'Shareholder and UBO countries', source: 'Countries → risk level (highest of all)' },
    { key: 'activity', label: 'Business activities', source: 'Business activities → risk level (highest of all)' },
    { key: 'legal_form', label: 'Legal form', source: 'Legal forms → risk level' },
    { key: 'screening', label: 'Screening (World-Check)', source: 'No match = low, possible match = medium, confirmed match = high' },
  ],
  VISA: [
    { key: 'nationality', label: 'Nationality', source: 'Countries → risk level' },
    { key: 'designation', label: 'Designation (profession)', source: 'Designations → risk level' },
    { key: 'sponsor', label: 'Sponsoring company', source: 'The company’s own risk category' },
    { key: 'screening', label: 'Screening (World-Check)', source: 'No match = low, possible match = medium, confirmed match = high' },
  ],
};

export const SCREENING = ['NO_MATCH', 'POSSIBLE', 'CONFIRMED'] as const;
export const screeningLevel: Record<(typeof SCREENING)[number], Level> = { NO_MATCH: 'LOW', POSSIBLE: 'MEDIUM', CONFIRMED: 'HIGH' };

const points = z.number().int().min(0).max(100);

export const riskConfigSchema = z
  .object({
    levelPoints: z.object({ LOW: points, MEDIUM: points, HIGH: points }),
    /** What a factor counts as when its master item has no risk level. */
    unrated: z.enum(['IGNORE', ...LEVELS]),
    factors: z.array(z.object({ key: z.string().max(40), weight: z.number().int().min(0).max(100), enabled: z.boolean() })).min(1).max(20),
    categories: z
      .array(
        z.object({
          key: z.enum(LEVELS),
          label: z.string().trim().min(1).max(60),
          labelAr: z.string().trim().max(60).optional(),
          /** Highest score in this category (inclusive). The last category must reach 100. */
          upTo: points,
          action: z.enum(ACTIONS),
          /** Re-review the record after this many months. */
          reviewMonths: z.number().int().min(1).max(120),
        }),
      )
      .min(1)
      .max(3),
    /** Any factor at HIGH puts the result in the highest category, whatever the score. */
    highFactorForcesTop: z.boolean(),
    screening: z.object({
      /** Name-match strength (0-100) from which a hit is a possible match needing review. */
      matchThreshold: points,
      /** Hits below this strength are cleared automatically. */
      autoClearBelow: points,
      ongoing: z.boolean(),
      rescreenMonths: z.number().int().min(1).max(60),
    }),
  })
  .superRefine((c, ctx) => {
    const ups = c.categories.map((x) => x.upTo);
    if (ups.some((u, i) => i > 0 && u <= ups[i - 1])) ctx.addIssue({ code: 'custom', message: 'Category limits must go up from one category to the next' });
    if (ups[ups.length - 1] !== 100) ctx.addIssue({ code: 'custom', message: 'The last category must go up to 100' });
    const keys = c.categories.map((x) => x.key);
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Each category level can be used once' });
    if (!(c.levelPoints.LOW <= c.levelPoints.MEDIUM && c.levelPoints.MEDIUM <= c.levelPoints.HIGH)) ctx.addIssue({ code: 'custom', message: 'Points must rise from low to medium to high' });
    if (c.screening.autoClearBelow > c.screening.matchThreshold) ctx.addIssue({ code: 'custom', message: 'Automatic clearing must be below the match threshold' });
    if (!c.factors.some((f) => f.enabled && f.weight > 0)) ctx.addIssue({ code: 'custom', message: 'Turn on at least one factor with a weight' });
    const fk = c.factors.map((f) => f.key);
    if (new Set(fk).size !== fk.length) ctx.addIssue({ code: 'custom', message: 'Each factor can appear once' });
  });

export type RiskConfig = z.infer<typeof riskConfigSchema>;

export function defaultRiskConfig(subject: RiskSubject): RiskConfig {
  const weights: Record<string, number> = subject === 'COMPANY' ? { country: 30, activity: 40, legal_form: 10, screening: 20 } : { nationality: 35, designation: 15, sponsor: 20, screening: 30 };
  return {
    levelPoints: { LOW: 10, MEDIUM: 50, HIGH: 100 },
    unrated: 'IGNORE',
    factors: FACTORS[subject].map((f) => ({ key: f.key, weight: weights[f.key] ?? 10, enabled: true })),
    categories: [
      { key: 'LOW', label: 'Low risk', labelAr: 'مخاطر منخفضة', upTo: 35, action: 'STANDARD', reviewMonths: 36 },
      { key: 'MEDIUM', label: 'Medium risk', labelAr: 'مخاطر متوسطة', upTo: 65, action: 'STANDARD', reviewMonths: 24 },
      { key: 'HIGH', label: 'High risk', labelAr: 'مخاطر مرتفعة', upTo: 100, action: 'EDD', reviewMonths: 12 },
    ],
    highFactorForcesTop: true,
    screening: { matchThreshold: 85, autoClearBelow: 60, ongoing: true, rescreenMonths: 12 },
  };
}

export interface RiskResult {
  score: number;
  category: RiskConfig['categories'][number];
  forced: boolean;
  breakdown: { factor: string; level: Level | null; points: number | null; weight: number; counted: boolean }[];
}

/** Highest of several levels; null when there are none. */
export function maxLevel(levels: (Level | null | undefined)[]): Level | null {
  let best = -1;
  for (const l of levels) if (l) best = Math.max(best, LEVELS.indexOf(l));
  return best < 0 ? null : LEVELS[best];
}

/**
 * Scores one record. `levels` holds each factor's level: undefined when the input did not mention the factor
 * (not counted), null when it did but the master item has no risk level (counted per `unrated`).
 */
export function scoreRisk(config: RiskConfig, levels: Record<string, Level | null | undefined>): RiskResult {
  let sum = 0;
  let weights = 0;
  let anyHigh = false;
  const breakdown: RiskResult['breakdown'] = [];
  for (const f of config.factors) {
    const given = levels[f.key];
    const level = given === null ? (config.unrated === 'IGNORE' ? null : config.unrated) : given ?? null;
    const counted = f.enabled && f.weight > 0 && level !== null;
    const pts = level ? config.levelPoints[level] : null;
    if (counted) {
      sum += f.weight * pts!;
      weights += f.weight;
      if (level === 'HIGH') anyHigh = true;
    }
    breakdown.push({ factor: f.key, level, points: pts, weight: f.weight, counted });
  }
  const score = weights ? Math.round(sum / weights) : 0;
  const byScore = config.categories.find((c) => score <= c.upTo) ?? config.categories[config.categories.length - 1];
  const top = config.categories[config.categories.length - 1];
  const forced = config.highFactorForcesTop && anyHigh && byScore !== top;
  return { score, category: forced ? top : byScore, forced, breakdown };
}
