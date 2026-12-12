import { describe, expect, it } from "vitest";
import { POST as passportRoute } from "@/app/api/passport/route";
import { DEMO_INPUT, type PassportResponse } from "@/shared/contracts";
import type { ProjectProfile } from "@/shared/matching";

const input = {
  ...DEMO_INPUT,
  process: "Контроль качества яблок на сортировочных линиях",
  monthlyVolume: 5_000,
  budget: 2_000_000,
};

const project: ProjectProfile = {
  industry: "agriculture",
  task: "inspection",
  target: { metric: "defectRecall", percent: 95 },
  requiredSkills: ["vision"],
  requiredIntegrations: ["cameras"],
  requireIndustryExperience: true,
  requireSupport: true,
  allowedFormats: ["studio"],
  minTeamSize: 3,
  deadlineDays: 90,
  dataComplexity: "high",
  critical: true,
  sites: 3,
};

function postPassport(body: unknown) {
  return passportRoute(new Request("http://localhost/api/passport", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
}

describe("POST /api/passport — подбор подрядчиков", () => {
  it("возвращает подходящие студии в порядке подбора и включает цель в паспорт", async () => {
    const response = await postPassport({ input, project });
    expect(response.status).toBe(200);
    const { passport, matching, solutions }: PassportResponse = await response.json();

    expect(passport?.estimatedBudget).toBe(input.ai.setupCost);
    expect(passport?.kpis.some(kpi => kpi.target.includes("95"))).toBe(true);
    expect(matching?.demo).toBe(true);
    const matches = matching?.matches ?? [];
    expect(matches.map(match => match.id)).toEqual(["demo-field", "demo-sort"]);
    expect(matches.length).toBeLessThanOrEqual(3);
    expect(solutions.map(item => item.id)).toEqual(matches.map(match => match.id));
    expect(solutions.every(item => item.demo)).toBe(true);
    for (const match of matches) {
      expect(match.format).toBe("studio");
      expect(match.setupPrice).toBeLessThanOrEqual(input.budget);
      expect(match.deliveryDays).toBeLessThanOrEqual(90);
      expect(match.reasons.length).toBeGreaterThan(0);
    }
  });

  it("сохраняет паспорт без предложений при отсутствии нужной интеграции", async () => {
    const response = await postPassport({
      input,
      project: { ...project, requiredIntegrations: ["custom-sorter-xyz"] },
    });
    expect(response.status).toBe(200);
    const data: PassportResponse = await response.json();
    expect(data.passport).not.toBeNull();
    expect(data.matching?.matches).toEqual([]);
    expect(data.matching?.excluded.length).toBeGreaterThan(0);
    expect(data.solutions).toEqual([]);
  });

  it.each([
    { target: { ...project.target, percent: 101 } },
    { target: { metric: "forecastError", percent: 10 } },
    { minTeamSize: 1.5 },
    { deadlineDays: -1 },
    { allowedFormats: ["unknown"] },
    { matches: [{ score: 100 }] },
  ])("отклоняет неверный профиль %j", async patch => {
    const response = await postPassport({ input, project: { ...project, ...patch } });
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("INVALID_REQUEST");
  });

  it.each([
    { strategy: "baseline", facts: { ...input, monthlyVolume: 100 } },
    { strategy: "prepare", facts: { ...input, readiness: { ...input.readiness, dataAccessAllowed: null } } },
  ])("пропускает подбор при рекомендации $strategy", async ({ facts }) => {
    const response = await postPassport({ input: facts, project });
    expect(response.status).toBe(200);
    const data: PassportResponse = await response.json();
    expect(data.passport).toBeNull();
    expect(data.matching).toBeUndefined();
    expect(data.solutions).toEqual([]);
    expect(data.nextSteps.length).toBeGreaterThan(0);
  });

  it("сохраняет прежний каталог для заявок без профиля проекта", async () => {
    const response = await postPassport({ input: DEMO_INPUT });
    expect(response.status).toBe(200);
    const data: PassportResponse = await response.json();
    expect(data.passport).not.toBeNull();
    expect(data.matching).toBeUndefined();
    expect(data.solutions).toHaveLength(3);
  });
});
