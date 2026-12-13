import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/analyze/route";
import { DEMO_INPUT, type AnalysisResult } from "@/shared/contracts";
import type { Effect } from "@/shared/effects";

function request(effects: Effect[], monthlyVolume = 1000) {
  return POST(new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input: { ...DEMO_INPUT, monthlyVolume, effects } }),
  }));
}

async function analyze(effects: Effect[], monthlyVolume = 1000) {
  const response = await request(effects, monthlyVolume);
  expect(response.status).toBe(200);
  const { result }: { result: AnalysisResult } = await response.json();
  return result.variants;
}

// Для каждого показателя экономия на одну операцию составляет 2 ₽ и 5 ₽.
const loss = { baseline: 0.1, automation: 0.08, ai: 0.05, unitValue: 100 };
const distance: Effect = { kind: "distance", baseline: 40, automation: 38, ai: 35, unitValue: 1 };
const effects: Effect[] = [
  { kind: "lostSales", ...loss },
  { kind: "conversion", baseline: 0.1, automation: 0.12, ai: 0.15, unitValue: 100 },
  { kind: "defects", ...loss },
  { kind: "errors", ...loss },
  { kind: "waste", ...loss },
  { kind: "downtime", baseline: 2, automation: 1.8, ai: 1.5, unitValue: 10 },
  distance,
];

describe("Отраслевая экономика через /api/analyze", () => {
  it.each(effects)("учитывает $kind отдельно для каждой стратегии", async effect => {
    const variants = await analyze([effect]);
    const automation = variants.find(v => v.strategy === "automation")!;
    const ai = variants.find(v => v.strategy === "ai")!;
    expect(automation.base.grossMonthly).toBeCloseTo(42000);
    expect(automation.base.netYear).toBeCloseTo(348000);
    expect(ai.base.grossMonthly).toBeCloseTo(53000);
    expect(ai.base.netYear).toBeCloseTo(336000);
    expect(variants.find(v => v.strategy === "baseline")?.base.netYear).toBe(0);
  });

  it("вычитает рост пробега и исключает убыточный вариант", async () => {
    const variants = await analyze([{ ...distance, ai: 100 }]);
    const ai = variants.find(v => v.strategy === "ai")!;
    expect(ai.base).toMatchObject({ grossMonthly: -12000, netYear: -444000, paybackMonths: null });
    expect(ai.eligible).toBe(false);
  });

  it("отклоняет повторный показатель с другой ценой", async () => {
    const response = await request([distance, { ...distance, unitValue: 5 }]);
    expect(response.status).toBe(400);
  });

  it("при нулевом объёме остаются только расходы", async () => {
    const variants = await analyze([distance], 0);
    expect(variants.find(v => v.strategy === "ai")?.base).toMatchObject({
      grossMonthly: 0, netYear: -300000, paybackMonths: null,
    });
  });

  it("при нулевой цене эффект совпадает с расчётом без отраслевой надбавки", async () => {
    const variants = await analyze([{ ...distance, unitValue: 0 }]);
    const original = await analyze([]);
    expect(variants.map(v => v.base)).toEqual(original.map(v => v.base));
  });
});
