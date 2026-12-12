import { z } from "zod";
import { caseSchema } from "@/shared/developer-schema";
import { projectProfileSchema } from "@/shared/project-schema";
import type { ReviewRequest } from "@/shared/marketplace";
import { analysisInputSchema } from "@/server/schemas";

export { profileSchema, caseSchema } from "@/shared/developer-schema";
export const uuidSchema = z.uuid();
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
