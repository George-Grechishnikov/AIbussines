import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, createApiClient } from "@/shared/api-client";
import { DEMO_INPUT, EMPTY_DRAFT } from "@/shared/contracts";

afterEach(() => vi.useRealTimers());
const json = (body: unknown, status = 200, headers?: HeadersInit) => new Response(JSON.stringify(body), { status, headers });

describe("frontend API transport", () => {
  it("sends the shared chat contract and returns guided as a successful response", async () => {
    const payload = { reply: "Анкета", draft: EMPTY_DRAFT, missing: ["process"], mode: "guided" };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(payload));
    const client = createApiClient({ fetcher });
    const request = { messages: [], draft: EMPTY_DRAFT };
    expect(await client.chat(request)).toEqual(payload);
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe("/api/chat");
    expect(options!.method).toBe("POST");
    expect(options!.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(options!.body as string)).toEqual(request);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("preserves zero values and shares the same input envelope across analysis and passport", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ result: {} })).mockResolvedValueOnce(json({ passport: null, solutions: [], nextSteps: [] }));
    const client = createApiClient({ baseUrl: "http://localhost:3000/", fetcher });
    const input = { ...DEMO_INPUT, monthlyVolume: 0, budget: 0 };
    await client.analyze({ input });
    await client.passport({ input });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["http://localhost:3000/api/analyze", "http://localhost:3000/api/passport"]);
    for (const [, options] of fetcher.mock.calls) expect(JSON.parse(options!.body as string)).toEqual({ input });
  });
  it("exposes Core unavailability as a typed error without an automatic retry", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ error: { code: "CORE_UNAVAILABLE", message: "Ядро не подключено" } }, 503));
    const promise = createApiClient({ fetcher }).analyze({ input: DEMO_INPUT });
    await expect(promise).rejects.toBeInstanceOf(ApiClientError);
    await expect(promise).rejects.toMatchObject({ status: 503, code: "CORE_UNAVAILABLE" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("passes the rate-limit cooldown to the interface", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ error: { code: "RATE_LIMITED", message: "Подождите" } }, 429, { "Retry-After": "60" }));
    await expect(createApiClient({ fetcher }).chat({ messages: [], draft: EMPTY_DRAFT })).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED", retryAfterSeconds: 60 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("reports non-JSON and empty responses without returning HTML to the interface", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("<h1>Proxy failure</h1>", { status: 502 })).mockResolvedValueOnce(json(null));
    const client = createApiClient({ fetcher });
    await expect(client.analyze({ input: DEMO_INPUT })).rejects.toMatchObject({ code: "INVALID_RESPONSE", status: 502 });
    await expect(client.analyze({ input: DEMO_INPUT })).rejects.toMatchObject({ code: "INVALID_RESPONSE", status: 200 });
  });
  it("converts network failures into safe messages", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("internal connection detail"));
    const promise = createApiClient({ fetcher }).analyze({ input: DEMO_INPUT });
    await expect(promise).rejects.toMatchObject({ code: "NETWORK_ERROR", status: 0 });
    await expect(promise).rejects.not.toThrow("internal connection detail");
  });
  it("does not start an already cancelled request", async () => {
    const controller = new AbortController(); controller.abort();
    const fetcher = vi.fn<typeof fetch>();
    await expect(createApiClient({ fetcher }).analyze({ input: DEMO_INPUT }, { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("cancels a superseded request and releases the abort listener", async () => {
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    const fetcher = vi.fn<typeof fetch>((_url, options) => new Promise((_resolve, reject) => {
      options!.signal!.addEventListener("abort", () => reject(new DOMException("abort", "AbortError")));
    }));
    const pending = createApiClient({ fetcher }).analyze({ input: DEMO_INPUT }, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });
  it("bounds the full response read, including a stalled JSON body", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>(async (_url, options) => ({
      status: 200, ok: true,
      json: () => new Promise((_resolve, reject) => options!.signal!.addEventListener("abort", () => reject(new DOMException("abort", "AbortError")))),
    } as Response));
    const pending = createApiClient({ fetcher, timeoutMs: 15000 }).analyze({ input: DEMO_INPUT });
    const rejected = expect(pending).rejects.toMatchObject({ code: "TIMEOUT", status: 0 });
    await vi.advanceTimersByTimeAsync(15000);
    await rejected;
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
