import { z } from "zod";
import { formats, industries, tasks, metrics, taskMetrics } from "./matching";
import type { DeveloperProfile, DeveloperCase } from "./marketplace";

function keys<T extends object>(value: T) {
  return z.enum(Object.keys(value) as (keyof T & string)[]);
}
const tag = z.string().trim().min(1).max(120);
const tags = z.array(tag).max(60).refine(values => new Set(values.map(value => value.toLowerCase())).size === values.length);
export const publicHttpsUrl = z.string().trim().max(1200).url().refine(value => {
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password;
});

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
  contactUrl: publicHttpsUrl.optional(),
}) satisfies z.ZodType<DeveloperProfile>;

export const caseSchema = z.strictObject({
  title: z.string().trim().min(3).max(140),
  contribution: z.string().trim().min(10).max(2000),
  industry: keys(industries), task: keys(tasks),
  evidenceUrls: z.array(publicHttpsUrl).min(1).max(5),
  result: z.strictObject({ metric: keys(metrics), percent: z.number().min(0).max(100) }).nullable(),
}).refine(value => !value.result || taskMetrics[value.task].includes(value.result.metric)) satisfies z.ZodType<DeveloperCase>;
