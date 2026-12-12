import { describe, expect, it } from "vitest";
import { matchContractors } from "../src/core/matching";
import { demoContractors } from "../src/server/contractors";
import type { ProjectProfile } from "../src/shared/matching";

const inspection: ProjectProfile = {
  industry: "agriculture", task: "inspection", target: { metric: "defectRecall", percent: 95 },
  requiredSkills: ["Vision"], requiredIntegrations: ["Cameras"],
  requireIndustryExperience: true, requireSupport: true, allowedFormats: ["studio"],
  minTeamSize: 1, deadlineDays: 90, dataComplexity: "high", critical: true, sites: 3,
};

describe("Подбор исполнителей", () => {
  it("отсекает медицину и одиночного исполнителя, учитывает только проверенные KPI", () => {
    const result = matchContractors(inspection, "ai", 2_000_000, 200_000, demoContractors);
    expect(result.matches.map(item => item.id)).toEqual(["demo-field", "demo-sort"]);
    expect(result.matches[0].netYear).toBe(650_000);
    expect(result.matches[1]).toMatchObject({ verifiedCases: 1, relevantCases: 2 });
    expect(result.complexity).toBe(65);
    expect(result.suggestedFormat).toBe("studio");
    expect(result.excluded.find(item => item.id === "demo-solo")?.reasons.join()).toContain("Формат");
    expect(result.excluded.find(item => item.id === "demo-clinic")?.reasons.join()).toContain("отрасли");
  });

  it("отличает желаемый KPI от обязательного опыта его достижения", () => {
    const profile = { ...inspection, requireProvenTarget: true };
    const result = matchContractors(profile, "ai", 2_000_000, 200_000, demoContractors);
    expect(result.matches.map(item => item.id)).toEqual(["demo-field"]);
  });

  it("проверяет, окупается ли фактическая цена в первый год", () => {
    expect(matchContractors(inspection, "ai", 2_000_000, 80_000, demoContractors).matches).toEqual([]);
    const affordable = matchContractors(inspection, "ai", 1_300_000, 150_000, demoContractors);
    expect(affordable.matches.map(item => item.id)).toEqual(["demo-sort"]);
  });

  it("учитывает обратное направление метрики ошибок в медицине", () => {
    const project: ProjectProfile = {
      ...inspection, industry: "medicine", task: "documents", target: { metric: "errorRate", percent: 2 },
      requiredSkills: ["ocr"], requiredIntegrations: ["CRM"], requireProvenTarget: true,
    };
    const result = matchContractors(project, "automation", 150_000, 32_000, demoContractors);
    expect(result.matches.map(item => item.id)).toEqual(["demo-clinic"]);
    project.target.percent = 0.5;
    expect(matchContractors(project, "automation", 150_000, 32_000, demoContractors).matches).toEqual([]);
  });

  it("соблюдает срок, подтверждение поддержки и размер команды", () => {
    const contractor = demoContractors[0];
    for (const changes of [{ deliveryDays: 91 }, { support: null }, { availablePeople: null }, { setupPrice: null }]) {
      const candidates = [{ ...contractor, ...changes }];
      expect(matchContractors(inspection, "ai", 2_000_000, 200_000, candidates).matches).toEqual([]);
    }
  });

  it("при равных условиях выдаёт стабильный топ-3 независимо от порядка каталога", () => {
    const candidates = ["d", "b", "a", "c"].map(id => ({ ...demoContractors[0], id }));
    const first = matchContractors(inspection, "ai", 2_000_000, 200_000, candidates);
    expect(first.matches.map(item => item.id)).toEqual(["a", "b", "c"]);
    expect(matchContractors(inspection, "ai", 2_000_000, 200_000, candidates.reverse())).toEqual(first);
  });
});
