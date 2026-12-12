import { z } from "zod";
import { formats, industries, tasks, metrics, taskMetrics } from "@/shared/matching";
import { projectProfileSchema } from "@/shared/project-schema";
import type { DeveloperProfile, DeveloperCase, ReviewRequest } from "@/shared/marketplace";
import { analysisInputSchema } from "@/server/schemas";

function keys<T extends object>(value: T) {
  return z.enum(Object.keys(value) as (keyof T & string)[]);
}
const tag = z.string().trim().min(1).max(120);
const tags = z.array(tag).max(60).refine(values => new Set(values.map(value => value.toLowerCase())).size === values.length);
export const uuidSchema = z.uuid();
export const profileSchema = z.strictObject({
  name: z.string().trim().min(2).max(120),
  summary: z.string().trim().min(10).max(2000),
  format: keys(formats),
  strategies: z.array(z.enum(["ai", "automation"])).min(1).max(2).refine(items => new Set(items).size === items.length),
  tasks: z.array(keys(tasks)).min(1).max(Object.keys(tasks).length).refine(items => new Set(items).size === items.length),
  skills: tags, integrations: tags,
  availablePeople: z.int().min(1).max(1000),
  setupPrice: z.number().min(0).max(1_000_000_000),
  deliveryDays: z.int().min(1).max(3650),
  support: z.boolean(),
}) satisfies z.ZodType<DeveloperProfile>;

const evidenceUrl = z.string().trim().max(1200).url().refine(value => {
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password;
});
export const caseSchema = z.strictObject({
  title: z.string().trim().min(3).max(140),
  contribution: z.string().trim().min(10).max(2000),
  industry: keys(industries), task: keys(tasks),
  evidenceUrls: z.array(evidenceUrl).min(1).max(5),
  result: z.strictObject({ metric: keys(metrics), percent: z.number().min(0).max(100) }).nullable(),
}).refine(value => !value.result || taskMetrics[value.task].includes(value.result.metric)) satisfies z.ZodType<DeveloperCase>;

export const profileActionSchema = z.strictObject({ action: z.enum(["submit", "pause"]), revision: z.int().positive() });
export const caseActionSchema = z.strictObject({ id: uuidSchema, revision: z.int().positive() });
export const caseEditSchema = caseActionSchema.extend({ details: caseSchema });

const reviewFields = { id: uuidSchema, revision: z.int().positive(), approve: z.boolean(), note: z.string().trim().min(1).max(1000).optional() };
export const reviewSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("profile"), ...reviewFields }),
  z.strictObject({ kind: z.literal("case"), ...reviewFields, experienceVerified: z.boolean(), kpiVerified: z.boolean() }),
]).refine(value => {
  if (!value.approve) return !!value.note && (value.kind !== "case" || (!value.experienceVerified && !value.kpiVerified));
  // A verified outcome is attributed only after confirming the applicant's role.
  return value.kind !== "case" || value.experienceVerified;
}) satisfies z.ZodType<ReviewRequest>;

export const marketplacePassportSchema = z.strictObject({ input: analysisInputSchema, project: projectProfileSchema });
