import { sourcesSchema } from '@/shared/fact-sources';
import { z } from 'zod';
import { effectLabels, validEffects } from '@/shared/effects';
import { industries } from '@/shared/matching';
import { publicHttpsUrl } from '@/shared/developer-schema';
import type { ChatMarketplaceResponse } from '@/shared/marketplace';
import { projectDraftSchema, projectProfileSchema } from '@/shared/project-schema';
export { projectDraftSchema, projectProfileSchema } from '@/shared/project-schema';

const number = z.number();
const nullableNumber = number.nullable();
const nullableBoolean = z.boolean().nullable();
const contractorEconomicsSchema = z.object({ netMonthly: number, paybackMonths: nullableNumber, maxSetupPrice: number, basis: z.string() }).optional();
const strings = z.array(z.string());
const strategy = z.enum(['baseline', 'automation', 'ai']);

export const readinessSchema = z.object({
  baselineMeasured: nullableBoolean, dataAvailable: nullableBoolean,
  integrationPossible: nullableBoolean, processOwner: nullableBoolean, dataAccessAllowed: nullableBoolean,
});

export const draftSchema = z.object({
  process: z.string().nullable(), monthlyVolume: nullableNumber,
  minutesPerItem: nullableNumber, hourlyCost: nullableNumber, budget: nullableNumber, readiness: readinessSchema,
});

export const assumptionSchema = z.object({
  setupCost: number, monthlyCost: number, timeReduction: number, qualityMeetsTarget: z.boolean(),
});

export const assumptionsSchema = z.object({
  realizationFactor: number, automation: assumptionSchema, ai: assumptionSchema,
});

export const inputSchema = assumptionsSchema.extend({
  sources: sourcesSchema.optional(),
  effects: z.array(z.object({
    estimated: z.array(z.enum(['automation', 'ai'])).max(2).optional(),
    kind: z.enum(Object.keys(effectLabels) as (keyof typeof effectLabels)[]),
    baseline: number, automation: number, ai: number, unitValue: number,
  })).max(7).refine(validEffects).optional(),
  process: z.string(), monthlyVolume: number, minutesPerItem: number,
  hourlyCost: number, budget: number, readiness: readinessSchema,
});

export const messageSchema = z.object({
  role: z.enum(['user', 'assistant']), content: z.string(),
});

export const chatResponseSchema = z.object({
  reply: z.string(), draft: draftSchema, missing: strings, mode: z.enum(['llm', 'guided']),
  projectDraft: projectDraftSchema.optional(), projectMissing: strings.optional(), project: projectProfileSchema.optional(),
});

const scenario = z.object({
  reduction: number, grossMonthly: number, netMonthly: number, netYear: number,
  roi: nullableNumber, paybackMonths: nullableNumber,
});

export const resultSchema = z.object({
  rulesVersion: z.string(), currentMonthlyLabor: number, readinessScore: number,
  readinessKnownWeight: number, readinessMissing: strings, blockers: strings,
  variants: z.array(z.object({
    strategy, conservative: scenario, base: scenario, optimistic: scenario,
    eligible: z.boolean(), reasons: strings,
  })).length(3).refine(variants => new Set(variants.map(variant => variant.strategy)).size === 3),
  recommendation: z.union([strategy, z.literal('prepare')]), reasons: strings,
});

export const analyzeResponseSchema = z.object({ result: resultSchema });

export const passportResponseSchema = z.object({
  passport: z.object({
    title: z.string(), goal: z.string(), requirements: strings, assumptions: strings,
    exclusions: strings, estimatedBudget: number,
    kpis: z.array(z.object({ name: z.string(), baseline: z.string(), target: z.string(), verification: z.string() })),
  }).nullable(),
  solutions: z.array(z.object({
    id: z.string(), title: z.string(), description: z.string(), reason: z.string(), demo: z.literal(true),
  })),
  nextSteps: strings,
  matching: z.object({
    complexity: number, suggestedFormat: z.enum(['individual', 'team', 'studio', 'integrator']), demo: z.literal(true),
    matches: z.array(z.object({
      id: z.string(), name: z.string(), format: z.enum(['individual', 'team', 'studio', 'integrator']),
      score: number, netYear: number, setupPrice: number, deliveryDays: nullableNumber,
      economics: contractorEconomicsSchema,
      verifiedCases: number, relevantCases: number, reasons: strings,
    })), excluded: z.array(z.object({ id: z.string(), reasons: strings })),
  }).optional(),
});

const format = z.enum(['individual', 'team', 'studio', 'integrator']);
export const chatMarketplaceSchema = z.object({
  catalog: z.literal('marketplace'), recommendation: z.enum(['automation', 'ai']),
  rulesVersion: z.string(), suggestedFormat: format, complexity: number, reasons: strings,
  matches: z.array(z.object({
    id: z.uuid(), name: z.string(), summary: z.string(), format,
    verification: z.enum(['verified_relevant', 'self_reported']),
    score: number, netYear: number, setupPrice: number, deliveryDays: nullableNumber,
    economics: contractorEconomicsSchema,
    verifiedCases: number, relevantCases: number, reasons: strings,
    skills: strings, integrations: strings,
    verifiedIndustries: z.array(z.enum(Object.keys(industries) as (keyof typeof industries)[])),
    contactUrl: publicHttpsUrl.optional(),
  })).max(10),
}) satisfies z.ZodType<ChatMarketplaceResponse>;
