import { expect, it } from "vitest";
import { POST } from "@/app/api/analyze/route";
import { analyze } from "@/core";
import { DEMO_INPUT } from "@/shared/contracts";
import type { Effect } from "@/shared/effects";

const defects: Effect = {
  kind: "defects", baseline: 0.1, automation: 0.1, ai: 0.05, unitValue: 100,
};

function request(effects: Effect[]) {
  return POST(new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input: { ...DEMO_INPUT, effects } }),
  }));
}

it("учитывает 50 предотвращённых дефектов в месяц", async () => {
  const response = await request([defects]);
  expect(response.status).toBe(200);
  const { result } = await response.json();
  expect(result.recommendation).toBe("ai");
  expect(result.variants).toContainEqual(expect.objectContaining({
    strategy: "ai", base: expect.objectContaining({ netYear: 336000 }),
  }));
});

it("отклоняет двойной учёт продаж", async () => {
  const response = await request([{ ...defects, kind: "conversion" }, { ...defects, kind: "lostSales" }]);
  expect(response.ok).toBe(false);
});

it("сохраняет отрицательный эффект и исключает окупаемость", async () => {
  const response = await request([{ ...defects, ai: 1 }]);
  expect(response.status).toBe(200);
  const { result } = await response.json();
  expect(result.variants).toContainEqual(expect.objectContaining({
    strategy: "ai", firstProfitableVolume: null, base: expect.objectContaining({ grossMonthly: -42000 }),
  }));
});

it("находит минимальный объём со строго положительным результатом", () => {
  const { variants } = analyze(DEMO_INPUT);
  expect(variants.find(v => v.strategy === "automation")?.firstProfitableVolume).toBe(326);
  expect(variants.find(v => v.strategy === "ai")?.firstProfitableVolume).toBe(521);
});
