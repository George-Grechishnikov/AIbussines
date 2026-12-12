import { describe, expect, it } from "vitest";
import { analyze } from "@/core";
import { POST as analyzeRoute } from "@/app/api/analyze/route";
import { POST as passportRoute } from "@/app/api/passport/route";
import { DEMO_INPUT } from "@/shared/contracts";
import type { AnalysisInput, AnalysisResult, PassportResponse } from "@/shared/contracts";

// No mocks in this file. Only a known placeholder may skip the economic acceptance checks.
let coreUnavailable = false;
try { analyze(structuredClone(DEMO_INPUT)); }
catch (error) {
  if (typeof error === "object" && error !== null && "code" in error && error.code === "CORE_UNAVAILABLE") coreUnavailable = true;
  else throw error;
}
const request = (input: AnalysisInput) => new Request("http://localhost/api/test", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input }),
});

it("reports whether the real Core is available through the API", async () => {
  const response = await analyzeRoute(request(DEMO_INPUT));
  expect(response.status).toBe(coreUnavailable ? 503 : 200);
  if (coreUnavailable) expect((await response.json()).error.code).toBe("CORE_UNAVAILABLE");
});

describe.skipIf(coreUnavailable)("real Core → Route Handlers acceptance (no mocks)", () => {
  it.each([
    { volume: 1000, recommendation: "automation", automationYear: 324000, aiYear: 276000 },
    { volume: 2000, recommendation: "ai", automationYear: 804000, aiYear: 852000 },
    { volume: 100, recommendation: "baseline", automationYear: -108000, aiYear: -242400 },
  ])("returns the agreed decision at $volume operations", async sample => {
    const response = await analyzeRoute(request({ ...DEMO_INPUT, monthlyVolume: sample.volume }));
    expect(response.status).toBe(200);
    const { result }: { result: AnalysisResult } = await response.json();
    expect(result.recommendation).toBe(sample.recommendation);
    expect(result.variants.find(item => item.strategy === "automation")!.base.netYear).toBeCloseTo(sample.automationYear, 2);
    expect(result.variants.find(item => item.strategy === "ai")!.base.netYear).toBeCloseTo(sample.aiYear, 2);
  });
  it("recalculates passports from changed inputs, including a refusal to implement", async () => {
    for (const [volume, expectedBudget] of [[1000, 60000], [2000, 120000], [100, null]] as const) {
      const response = await passportRoute(request({ ...DEMO_INPUT, monthlyVolume: volume }));
      expect(response.status).toBe(200);
      const data: PassportResponse = await response.json();
      if (expectedBudget === null) {
        expect(data.passport).toBeNull();
        expect(data.solutions).toEqual([]);
      } else {
        expect(data.passport!.estimatedBudget).toBe(expectedBudget);
        expect(data.solutions.length).toBeGreaterThanOrEqual(2);
        expect(data.solutions.every(item => item.demo)).toBe(true);
      }
    }
  });
  it("returns preparation steps instead of a passport when data access is unknown", async () => {
    const input = { ...DEMO_INPUT, readiness: { ...DEMO_INPUT.readiness, dataAccessAllowed: null } };
    const response = await passportRoute(request(input));
    expect(response.status).toBe(200);
    const data: PassportResponse = await response.json();
    expect(data.passport).toBeNull();
    expect(data.solutions).toEqual([]);
    expect(data.nextSteps.length).toBeGreaterThan(0);
  });
});
