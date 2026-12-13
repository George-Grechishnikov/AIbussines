import { sourcesSchema } from '@/shared/fact-sources';
import { effectLabels, validEffects } from "@/shared/effects";
import { z } from "zod";
import type { AnalysisInput, AnalysisResult, ChatRequest, Draft, PassportRequest } from "@/shared/contracts";
import { projectDraftSchema, projectFields, projectProfileSchema } from "@/shared/project-schema";
export { projectDraftSchema, projectProfileSchema } from "@/shared/project-schema";
import type { ProjectProfile } from "@/shared/matching";

const nonnegative = z.number().finite().min(0);
const money = nonnegative.max(1_000_000_000);
const fraction = nonnegative.max(1);
const processName = z.string().trim().min(1).max(300);
const volume = nonnegative.int().max(10_000_000);
const minutes = nonnegative.max(1440);
const readinessShape = {
  baselineMeasured: z.boolean().nullable(),
  dataAvailable: z.boolean().nullable(),
  integrationPossible: z.boolean().nullable(),
  processOwner: z.boolean().nullable(),
  dataAccessAllowed: z.boolean().nullable(),
};
export const readinessSchema = z.strictObject(readinessShape);
const draftShape = {
  process: processName.nullable(), monthlyVolume: volume.nullable(),
  minutesPerItem: minutes.nullable(), hourlyCost: money.nullable(), budget: money.nullable(),
  readiness: readinessSchema,
};
export const draftSchema = z.strictObject(draftShape) satisfies z.ZodType<Draft>;
export const patchSchema = z.strictObject({
  ...draftShape,
  readiness: readinessSchema.partial(),
}).partial();
export type DraftPatch = z.infer<typeof patchSchema>;
const assumptionSchema = z.strictObject({
  setupCost: money, monthlyCost: money, timeReduction: fraction, qualityMeetsTarget: z.boolean(),
});

export const analysisInputSchema = z.strictObject({
  sources: sourcesSchema.optional(),
  effects: z.array(z.strictObject({
    estimated: z.array(z.enum(['automation', 'ai'])).max(2).optional(),
    kind: z.enum(Object.keys(effectLabels) as (keyof typeof effectLabels)[]), baseline: nonnegative, automation: nonnegative,
    ai: nonnegative, unitValue: money,
  })).max(7).refine(validEffects).optional(),
  process: processName, monthlyVolume: volume, minutesPerItem: minutes, hourlyCost: money,
  budget: money, readiness: readinessSchema, realizationFactor: fraction,
  automation: assumptionSchema, ai: assumptionSchema,
}) satisfies z.ZodType<AnalysisInput>;
export const analyzeRequestSchema = z.strictObject({ input: analysisInputSchema });

// Модель иногда явно заполняет неизвестные поля значением null.
const projectPatchSchema = z.preprocess(value => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const fields = { ...value } as Record<string, unknown>;
  if (Array.isArray(fields.target) && fields.target.length === 1) fields.target = fields.target[0];
  for (const key of Object.keys(projectFields.shape) as (keyof ProjectProfile)[]) {
    if (!projectFields.shape[key].safeParse(fields[key]).success) delete fields[key];
  }
  return fields;
}, projectDraftSchema);

export const llmResponseSchema = z.strictObject({
  reply: z.string().trim().min(1).max(1600), patch: patchSchema, projectPatch: projectPatchSchema.optional(),
  evidence: z.record(z.string(), z.string().max(500)).optional(),
});
export const chatRequestSchema = z.strictObject({
  messages: z.array(z.strictObject({
    role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000),
  })).max(100),
  draft: draftSchema, projectDraft: projectDraftSchema.optional(),
}) satisfies z.ZodType<ChatRequest>;
export const passportRequestSchema = z.strictObject({
  input: analysisInputSchema,
  project: projectProfileSchema.optional(),
}) satisfies z.ZodType<PassportRequest>;

const scenarioSchema = z.strictObject({
  reduction: fraction, grossMonthly: z.number().finite(),
  netMonthly: z.number().finite(), netYear: z.number().finite(),
  roi: z.number().finite().nullable(), paybackMonths: nonnegative.nullable(),
});
const strategySchema = z.enum(["baseline", "automation", "ai"]);
export const analysisResultSchema = z.strictObject({
  rulesVersion: z.string().min(1), currentMonthlyLabor: nonnegative,
  readinessScore: nonnegative.max(100), readinessKnownWeight: nonnegative.max(100),
  readinessMissing: z.array(z.string()), blockers: z.array(z.string()),
  variants: z.array(z.strictObject({
    firstProfitableVolume: z.int().positive().nullable().optional(),
    strategy: strategySchema, conservative: scenarioSchema, base: scenarioSchema,
    optimistic: scenarioSchema, eligible: z.boolean(), reasons: z.array(z.string()),
  })).length(3).refine(items => new Set(items.map(item => item.strategy)).size === 3),
  recommendation: z.enum(["baseline", "automation", "ai", "prepare"]),
  reasons: z.array(z.string()),
}).refine(result => result.recommendation === "prepare" || result.variants.some(
  variant => variant.strategy === result.recommendation && variant.eligible,
)) satisfies z.ZodType<AnalysisResult>;
