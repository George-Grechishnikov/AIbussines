import { describe, expect, it } from "vitest";
import { splitTags } from "@/app/developer/editor";
import { caseSchema } from "@/shared/developer-schema";

const project = {
  title: "Приём заявок", contribution: "Настроил передачу данных в CRM.",
  industry: "retail", task: "requests", evidenceUrls: ["https://example.org/case"], result: null,
};

describe("Developer forms", () => {
  it("preserves spelling and order while ignoring empty and repeated tags", () => {
    expect(splitTags("SQL, , Python, sql, 1С, 1с,")).toEqual(["SQL", "Python", "1С"]);
  });
  it("allows evidence without a measured result and checks KPI compatibility", () => {
    expect(caseSchema.safeParse(project).success).toBe(true);
    const result = { metric: "mileageReduction", percent: 30 };
    expect(caseSchema.safeParse({ ...project, result }).success).toBe(false);
    expect(caseSchema.safeParse({ ...project, task: "routing", result }).success).toBe(true);
  });
  it.each([[], ["http://example.org"], ["https://name:secret@example.org"], Array(6).fill("https://example.org")])(
    "requires one to five HTTPS links without credentials (%#)", (...evidenceUrls) => {
      expect(caseSchema.safeParse({ ...project, evidenceUrls }).success).toBe(false);
    },
  );
});
