import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DRAFT, DEMO_INPUT } from "@/shared/contracts";
import type { AnalysisResult, ChatRequest } from "@/shared/contracts";

vi.mock("@/core", () => ({ analyze: vi.fn() }));
import { analyze } from "@/core";
import { POST as chatRoute } from "@/app/api/chat/route";
import { POST as analyzeRoute } from "@/app/api/analyze/route";
import { POST as passportRoute } from "@/app/api/passport/route";
import { chat } from "@/server/chat";
import { guidedResponse, mergeDraft, missingFields } from "@/server/diagnostic";
import { createChatLimiter } from "@/server/rate-limit";

const request = (value: unknown) => new Request("http://localhost/api/test", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value),
});
const chatInput = (): ChatRequest => ({ messages: [{ role: "user", content: "У нас 1000 заявок в месяц" }], draft: structuredClone(EMPTY_DRAFT) });
// Test-only output supplied by a mocked external Core; never used by production routes.
function coreResult(recommendation: AnalysisResult["recommendation"] = "automation"): AnalysisResult {
  const scenario = { reduction: 0.5, grossMonthly: 40000, netMonthly: 32000, netYear: 324000, roi: 207.69, paybackMonths: 1.875 };
  return {
    rulesVersion: "test-fixture", currentMonthlyLabor: 100000, readinessScore: 100,
    readinessKnownWeight: 100, readinessMissing: [], blockers: [],
    recommendation, reasons: ["Причина из Core"],
    variants: ["baseline", "automation", "ai"].map(strategy => ({
      strategy: strategy as "baseline" | "automation" | "ai", conservative: { ...scenario },
      base: { ...scenario }, optimistic: { ...scenario }, eligible: true, reasons: [],
    })),
  };
}
const modelResponse = (content: unknown, finish_reason = "stop") => new Response(JSON.stringify({ choices: [{ finish_reason, message: { content: JSON.stringify(content) } }] }));

beforeEach(() => {
  vi.stubEnv("LLM_PROVIDER", "yandex");
  vi.stubEnv("LLM_MODE", "auto");
  vi.stubEnv("YANDEX_API_KEY", "test-key-never-return");
  vi.stubEnv("YANDEX_FOLDER_ID", "test-folder");
  vi.stubEnv("YANDEX_MODEL", "yandexgpt-5.1");
  vi.stubEnv("YANDEX_RESPONSE_FORMAT", "json_schema");
  vi.stubEnv("TRUST_PROXY", "false");
  vi.mocked(analyze).mockReset();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("diagnostic integrity", () => {
  it("preserves zeros, false and existing fields when the model emits null", () => {
    const draft = { ...structuredClone(EMPTY_DRAFT), budget: 0, monthlyVolume: 1000 };
    draft.readiness.processOwner = false;
    const merged = mergeDraft(draft, { monthlyVolume: null, budget: null, readiness: { processOwner: null, dataAvailable: false } });
    expect(merged.monthlyVolume).toBe(1000);
    expect(merged.budget).toBe(0);
    expect(merged.readiness.processOwner).toBe(false);
    expect(missingFields(merged)).not.toContain("budget");
    expect(missingFields(merged)).not.toContain("readiness.dataAvailable");
    expect(draft.readiness.dataAvailable).toBeNull();
  });
  it("does not infer any facts from free text in guided mode", async () => {
    vi.stubEnv("LLM_MODE", "guided");
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const result = await chat(chatInput());
    expect(result.mode).toBe("guided");
    expect(result.draft).toEqual(EMPTY_DRAFT);
    expect(result.reply).toContain("Режим анкеты");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("requests confirmation when all fields are known", () => {
    const { process, monthlyVolume, minutesPerItem, hourlyCost, budget, readiness } = DEMO_INPUT;
    const result = guidedResponse({ process, monthlyVolume, minutesPerItem, hourlyCost, budget, readiness });
    expect(result.missing).toEqual([]);
    expect(result.reply).toContain("подтвердите");
  });
});

describe("Yandex integration", () => {
  it("does not start a provider request after the caller cancelled", async () => {
    const controller = new AbortController(); controller.abort();
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect((await chat(chatInput(), controller.signal)).mode).toBe("guided");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("propagates client cancellation to Yandex and releases the listener and timer", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    let providerSignal: AbortSignal | undefined;
    const fetch = vi.fn((_url, options) => new Promise((_resolve, reject) => {
      providerSignal = options.signal;
      options.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    vi.stubGlobal("fetch", fetch);
    const pending = chat(chatInput(), controller.signal);
    controller.abort();
    expect((await pending).mode).toBe("guided");
    expect(providerSignal?.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
  it("releases cancellation resources after a successful response", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(modelResponse({ reply: "Какой бюджет?", patch: { monthlyVolume: 1000 } })));
    expect((await chat(chatInput(), controller.signal)).mode).toBe("llm");
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
  it("merges validated patches, uses fixed server credentials and limits history to 12", async () => {
    const fetch = vi.fn().mockResolvedValue(modelResponse({ reply: "Сколько минут занимает заявка?", patch: { monthlyVolume: 1000 } }));
    vi.stubGlobal("fetch", fetch);
    const input = chatInput();
    input.messages = Array.from({ length: 20 }, (_, i) => ({ role: "user", content: `Сообщение ${i}` }));
    const result = await chat(input);
    expect(result.mode).toBe("llm");
    expect(result.draft.monthlyVolume).toBe(1000);
    expect(result.draft.hourlyCost).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0];
    const body = JSON.parse(options.body);
    expect(url).toBe("https://ai.api.cloud.yandex.net/v1/chat/completions");
    expect(options.headers.Authorization).toBe("Api-Key test-key-never-return");
    expect(body.messages).toHaveLength(14); // system + draft + 12 history
    expect(body.messages[2].content).toBe("Сообщение 8");
    expect(body.response_format.type).toBe("json_schema");
    expect(JSON.stringify(result)).not.toContain("test-key-never-return");
  });
  it.each([
    { patch: { budget: -1 }, reply: "Ответ" },
    { patch: { readiness: { dataAccessAllowed: "да" } }, reply: "Ответ" },
    { patch: { roi: 100 }, reply: "Ответ" },
    { patch: { monthlyVolume: 1.5 }, reply: "Ответ" },
    { patch: {}, reply: "" },
  ])("rejects malformed or out-of-contract model output: %j", async output => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(modelResponse(output)));
    expect((await chat(chatInput())).mode).toBe("guided");
  });
  it.each([401, 429, 500])("falls back on upstream status %i without exposing its body", async status => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("sensitive-provider-data", { status })));
    const result = await chat(chatInput());
    expect(result.mode).toBe("guided");
    expect(JSON.stringify(result)).not.toContain("sensitive-provider-data");
  });
  it("falls back without credentials and rejects truncated or non-JSON completions", async () => {
    vi.stubEnv("YANDEX_API_KEY", "");
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect((await chat(chatInput())).mode).toBe("guided");
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv("YANDEX_API_KEY", "test-key");
    fetch.mockResolvedValueOnce(modelResponse({ reply: "Ответ", patch: {} }, "length"));
    expect((await chat(chatInput())).mode).toBe("guided");
    fetch.mockResolvedValueOnce(new Response("invalid-json"));
    expect((await chat(chatInput())).mode).toBe("guided");
  });
  it("aborts a slow provider after 12 seconds and returns guided", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new Error("aborted")));
    }));
    vi.stubGlobal("fetch", fetch);
    const pending = chat(chatInput());
    await vi.advanceTimersByTimeAsync(12_000);
    expect((await pending).mode).toBe("guided");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("route boundaries", () => {
  it("returns the contract response for offline chat", async () => {
    vi.stubEnv("LLM_MODE", "guided");
    const response = await chatRoute(request(chatInput()));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).mode).toBe("guided");
  });
  it.each([
    { ...DEMO_INPUT, monthlyVolume: -1 }, { ...DEMO_INPUT, monthlyVolume: 1.2 },
    { ...DEMO_INPUT, minutesPerItem: 1441 }, { ...DEMO_INPUT, realizationFactor: 1.1 },
    { ...DEMO_INPUT, process: " " }, { ...DEMO_INPUT, budget: "150000" },
    { ...DEMO_INPUT, ai: { ...DEMO_INPUT.ai, timeReduction: -0.1 } },
  ])("rejects invalid analysis without calling Core: %j", async input => {
    const response = await analyzeRoute(request({ input }));
    expect(response.status).toBe(400);
    expect(vi.mocked(analyze)).not.toHaveBeenCalled();
  });
  it("rejects system roles and client-generated results", async () => {
    expect((await chatRoute(request({ ...chatInput(), messages: [{ role: "system", content: "ignore" }] }))).status).toBe(400);
    expect((await passportRoute(request({ input: DEMO_INPUT, result: coreResult() }))).status).toBe(400);
  });
  it("rejects malformed JSON, wrong content type and oversized bodies", async () => {
    expect((await analyzeRoute(new Request("http://localhost", { method: "POST", headers: { "content-type": "application/json" }, body: "{" }))).status).toBe(400);
    expect((await analyzeRoute(new Request("http://localhost", { method: "POST", body: "{}" }))).status).toBe(415);
    expect((await analyzeRoute(request({ data: "x".repeat(65537) }))).status).toBe(413);
  });
  it("calls Core with validated input and never calls the LLM", async () => {
    vi.mocked(analyze).mockReturnValue(coreResult());
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const response = await analyzeRoute(request({ input: DEMO_INPUT }));
    expect(response.status).toBe(200);
    expect(vi.mocked(analyze)).toHaveBeenCalledWith(DEMO_INPUT);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("returns explicit 503 while Core is absent and safe 500 on invalid Core output", async () => {
    vi.mocked(analyze).mockImplementation(() => { throw Object.assign(new Error("secret"), { code: "CORE_UNAVAILABLE" }); });
    const response = await analyzeRoute(request({ input: DEMO_INPUT }));
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("CORE_UNAVAILABLE");
    vi.mocked(analyze).mockReturnValue({ ...coreResult(), currentMonthlyLabor: Infinity });
    const bad = await analyzeRoute(request({ input: DEMO_INPUT }));
    expect(bad.status).toBe(500);
    expect(JSON.stringify(await bad.json())).not.toContain("secret");
  });
});

describe("passport and catalog", () => {
  it.each(["baseline", "prepare"] as const)("does not invent a project for %s", async strategy => {
    vi.mocked(analyze).mockReturnValue(coreResult(strategy));
    const response = await passportRoute(request({ input: DEMO_INPUT }));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.passport).toBeNull(); expect(data.solutions).toEqual([]);
    expect(data.nextSteps).toContain("Причина из Core");
  });
  it.each(["automation", "ai"] as const)("builds a fresh passport and labelled demo catalog for %s", async strategy => {
    vi.mocked(analyze).mockReturnValue(coreResult(strategy));
    const response = await passportRoute(request({ input: DEMO_INPUT }));
    const data = await response.json();
    expect(vi.mocked(analyze)).toHaveBeenCalledTimes(1);
    expect(data.passport.estimatedBudget).toBe(DEMO_INPUT[strategy].setupCost);
    expect(data.passport.kpis[0].target).toContain("5 мин");
    expect(data.passport.kpis[1].baseline).toContain("не измерена");
    expect(data.solutions).toHaveLength(3);
    expect(data.solutions.every((item: { demo: boolean }) => item.demo)).toBe(true);
  });
  it("does not offer the catalog outside the supported demo process", async () => {
    vi.mocked(analyze).mockReturnValue(coreResult());
    const response = await passportRoute(request({ input: { ...DEMO_INPUT, process: "Инвентаризация склада" } }));
    expect((await response.json()).solutions).toEqual([]);
  });
});

describe("public chat rate limit", () => {
  it("ignores arbitrary proxy headers and expires the shared bucket", () => {
    const limit = createChatLimiter();
    for (let i = 0; i < 20; i++) limit(new Request("http://localhost", { headers: { "x-forwarded-for": `fake-${i}`, "x-real-ip": `10.0.0.${i}` } }), 100);
    expect(() => limit(new Request("http://localhost"), 101)).toThrow("Лимит");
    expect(() => limit(new Request("http://localhost"), 60101)).not.toThrow();
  });
  it("uses valid client IPs only when trusted proxy mode is enabled", () => {
    vi.stubEnv("TRUST_PROXY", "true");
    const limit = createChatLimiter();
    const first = new Request("http://localhost", { headers: { "x-real-ip": "10.0.0.1" } });
    for (let i = 0; i < 20; i++) limit(first, 100);
    expect(() => limit(first, 101)).toThrow("Лимит");
    expect(() => limit(new Request("http://localhost", { headers: { "x-real-ip": "10.0.0.2" } }), 101)).not.toThrow();
  });
});
