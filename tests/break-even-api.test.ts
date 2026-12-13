import { expect, it } from "vitest";
import { POST as analyze } from "@/app/api/analyze/route";
import { POST as passport } from "@/app/api/passport/route";
import { DEMO_INPUT, type AnalysisInput, type AnalyzeResponse, type PassportResponse } from "@/shared/contracts";

function post(input: AnalysisInput) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input }),
  });
}

it.each([1000, 2000])("переносит порог выбранного варианта в паспорт при объёме %i", async monthlyVolume => {
  const input = { ...DEMO_INPUT, monthlyVolume };
  const response = await analyze(post(input));
  expect(response.status).toBe(200);
  const { result }: AnalyzeResponse = await response.json();
  const investments = result.variants.filter(variant => variant.strategy !== "baseline");
  expect(investments).toHaveLength(2);
  for (const variant of investments) {
    expect(variant.reasons).toContainEqual(expect.stringContaining("12 мес"));
  }
  const selected = investments.find(variant => variant.strategy === result.recommendation);
  const data: PassportResponse = await (await passport(post(input))).json();
  const kpi = data.passport?.kpis.find(item => item.name === "Порог окупаемости за 12 месяцев");
  expect(kpi?.target).toContain("12 мес");
  expect(selected?.reasons).toContain(kpi?.target);
});

it.each(["errors", "conversion"] as const)("поясняет базу расчёта сценарных гипотез для %s", async kind => {
  const response = await passport(post({
    ...DEMO_INPUT,
    effects: [{ kind, baseline: 0.1, automation: kind === "conversion" ? 0.37 : 0.07,
      ai: kind === "conversion" ? 0.37 : 0.07, estimated: ["automation", "ai"], unitValue: 100 }],
  }));
  expect(response.status).toBe(200);
  const data: PassportResponse = await response.json();
  expect(data.passport?.kpis.some(item => item.target.includes("сценарная гипотеза"))).toBe(true);
  const note = data.passport?.assumptions.find(line => line.includes("10%, 30% и 50%"));
  expect(note).toContain(kind === "conversion" ? "разницы между текущей конверсией и 100%" : "текущего значения");
});
