import { z } from "zod";
import { formats, industries, metrics, taskMetrics, tasks } from "./matching";
import type { ProjectProfile } from "./matching";
const nonnegative = z.number().finite().min(0);
// Use the shared dictionaries as the source of permitted profile values.
function dictionaryKey<T extends object>(dictionary: T) {
  return z.enum(Object.keys(dictionary) as (keyof T & string)[]);
}

const requirements = z.array(z.string().trim().min(1).max(120)).max(100)
  .refine(items => new Set(items.map(item => item.toLowerCase())).size === items.length);

export const projectFields = z.strictObject({
  industry: dictionaryKey(industries),
  task: dictionaryKey(tasks),
  target: z.strictObject({
    metric: dictionaryKey(metrics),
    percent: nonnegative.max(100),
  }),
  requiredSkills: requirements,
  requiredIntegrations: requirements,
  requireProvenTarget: z.boolean().optional(),
  requireIndustryExperience: z.boolean(),
  requireSupport: z.boolean(),
  allowedFormats: z.array(dictionaryKey(formats)).refine(items => new Set(items).size === items.length),
  minTeamSize: z.int().positive(),
  deadlineDays: z.int().positive().nullable(),
  dataComplexity: z.enum(["low", "medium", "high"]),
  critical: z.boolean(),
  sites: z.int().positive(),
});
export const projectDraftSchema = projectFields.partial();
export const projectProfileSchema = projectFields.refine(project => taskMetrics[project.task].includes(project.target.metric), {
  path: ["target", "metric"],
  message: "Показатель должен соответствовать выбранной задаче.",
}) satisfies z.ZodType<ProjectProfile>;
