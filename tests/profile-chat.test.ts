import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as chat } from "@/app/api/chat/route";
import { POST as passport } from "@/app/api/passport/route";
import { gigachatCompletion } from "@/server/gigachat";
import { DEMO_INPUT, type ChatResponse, type Draft, type PassportResponse } from "@/shared/contracts";
import type { ProjectProfile } from "@/shared/matching";

vi.mock("@/server/gigachat", () => ({ gigachatCompletion: vi.fn() }));

const draft: Draft = {
  process: "Контроль качества яблок на сортировочных линиях",
  monthlyVolume: 5_000,
  minutesPerItem: 10,
  hourlyCost: 600,
  budget: 2_000_000,
  readiness: DEMO_INPUT.readiness,
};

const project: ProjectProfile = {
  industry: "agriculture",
  task: "inspection",
  target: { metric: "defectRecall", percent: 95 },
  requiredSkills: ["vision"],
  requiredIntegrations: ["cameras"],
  requireIndustryExperience: true,
  requireProvenTarget: true,
  requireSupport: true,
  allowedFormats: ["studio"],
  minTeamSize: 3,
  deadlineDays: 90,
  dataComplexity: "high",
  critical: true,
  sites: 3,
};

function request(path: string, body: unknown) {
  return new Request(`http://localhost/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function ask(content: string, projectDraft: Partial<ProjectProfile>): Promise<ChatResponse> {
  const messages = [{ role: "user", content }];
  const response = await chat(request("chat", { messages, draft, projectDraft }));
  expect(response.status).toBe(200);
  return response.json();
}

describe("Профиль проекта от чата до подбора", () => {
  beforeEach(() => {
    vi.stubEnv("LLM_MODE", "auto");
    vi.stubEnv("LLM_PROVIDER", "gigachat");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(gigachatCompletion).mockReset();
  });

  it("собирает профиль по шагам и передаёт подтверждённые требования в паспорт", async () => {
    const { industry, task, target, ...requirements } = project;
    vi.mocked(gigachatCompletion)
      .mockResolvedValueOnce({ reply: "Какой KPI?", patch: {}, projectPatch: { industry, task, critical: false }, evidence: { industry: "сельском хозяйстве", task: "проверяем качество", critical: "выключено" } })
      .mockResolvedValueOnce({ reply: "Проверьте профиль.", patch: {}, projectPatch: { target }, evidence: { target: "95% дефектов" } });

    const first = await ask("В сельском хозяйстве проверяем качество яблок.", requirements);
    expect(first.mode).toBe("llm");
    expect(first.projectDraft).toEqual({ ...requirements, industry, task });
    expect(first.projectMissing).toEqual(["target"]);
    expect(first.project).toBeUndefined();

    const second = await ask("Нужно обнаруживать 95% дефектов.", first.projectDraft!);
    expect(second.projectMissing).toEqual([]);
    expect(second.project).toEqual(project);

    const response = await passport(request("passport", {
      input: { ...DEMO_INPUT, ...second.draft },
      project: second.project,
    }));
    expect(response.status).toBe(200);
    const result: PassportResponse = await response.json();
    expect(result.solutions.map(item => item.id)).toEqual(["demo-field"]);
    expect(result.passport?.kpis.some(kpi => kpi.target.includes("95"))).toBe(true);
  });

  it("сохраняет классификацию и запрашивает неподтверждённые требования", async () => {
    vi.mocked(gigachatCompletion).mockResolvedValueOnce({
      reply: "Какой KPI?", patch: {},
      projectPatch: { industry: "medicine", task: "requests", allowedFormats: ["studio"], critical: true },
      evidence: { allowedFormats: "только студия", critical: "процесс критичный" },
    });
    const result = await ask("В стоматологии теряем заявки. Нужна только студия.", {});
    expect(result.projectDraft).toEqual({ industry: "medicine", task: "requests", allowedFormats: ["studio"] });
    expect(result.projectMissing).toContain("critical");
    expect(result.project).toBeUndefined();
  });

  it("после смены задачи запрашивает подходящий KPI", async () => {
    vi.mocked(gigachatCompletion).mockResolvedValueOnce({
      reply: "Какой показатель важен?", patch: {}, projectPatch: { task: "forecasting" }, evidence: { task: "прогнозировать спрос" },
    });
    const result = await ask("Вместо сортировки хотим прогнозировать спрос.", project);
    expect(result.projectDraft?.task).toBe("forecasting");
    expect(result.projectDraft?.target).toBeUndefined();
    expect(result.projectMissing).toContain("target");
    expect(result.project).toBeUndefined();
  });

  it("сохраняет явные ответы в анкете без обращения к модели", async () => {
    vi.stubEnv("LLM_MODE", "guided");
    const partial = { requireSupport: false, allowedFormats: [], deadlineDays: null };
    const result = await ask("Продолжим", partial);
    expect(result.mode).toBe("guided");
    expect(result.projectDraft).toEqual(partial);
    expect(result.projectMissing).toContain("industry");
    expect(result.projectMissing).not.toContain("deadlineDays");
    expect(result.project).toBeUndefined();
    expect(gigachatCompletion).not.toHaveBeenCalled();
  });
});
