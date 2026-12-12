import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DRAFT, type ChatRequest } from "@/shared/contracts";

const endpoint = "http://127.0.0.1:11434/api/chat";
const model = "qwen2.5:1.5b";
const request: ChatRequest = {
  draft: { ...EMPTY_DRAFT, process: "Проверка счетов" },
  messages: [{ role: "user", content: "За месяц проверяем 800 счетов, по 12 минут на каждый." }],
  projectDraft: {},
};

function completion(content: string) {
  return Response.json({ model, done: true, message: { role: "assistant", content } });
}

describe("Локальная диагностика через Ollama", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("LLM_MODE", "auto");
    vi.stubEnv("LLM_PROVIDER", "ollama");
    vi.stubEnv("OLLAMA_MODEL", model);
    // Даже при доступных облачных ключах локальный диалог не должен покидать компьютер.
    vi.stubEnv("GIGACHAT_AUTH_KEY", "secret-gigachat");
    vi.stubEnv("YANDEX_API_KEY", "secret-yandex");
    vi.stubEnv("YANDEX_FOLDER_ID", "secret-folder");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("дополняет карточку и отправляет сообщение без облачных ключей", async () => {
    const { chat } = await import("@/server/chat");
    fetchMock.mockResolvedValueOnce(completion(JSON.stringify({
      reply: "Сколько стоит час работы бухгалтера?",
      patch: { monthlyVolume: 800, minutesPerItem: 12 },
      projectPatch: {}, evidence: {},
    })));

    const result = await chat(request);
    expect(result.mode).toBe("llm");
    expect(result.draft).toEqual({ ...request.draft, monthlyVolume: 800, minutesPerItem: 12 });
    expect(result.missing).toContain("hourlyCost");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(endpoint);
    const headers = new Headers(options?.headers);
    expect(headers.has("authorization")).toBe(false);
    const body = JSON.parse(String(options?.body));
    expect(body).toMatchObject({ model, stream: false });
    expect(JSON.stringify(body.messages)).toContain(request.messages[0].content);
    expect(JSON.stringify([Object.fromEntries(headers), body, result])).not.toContain("secret-");
  });

  it.each(["отказ сети", "невалидный JSON"])("при сбое (%s) сохраняет карточку и не вызывает облачные API", async failure => {
    const { chat } = await import("@/server/chat");
    if (failure === "отказ сети") fetchMock.mockRejectedValue(new TypeError("secret-network"));
    else fetchMock.mockResolvedValueOnce(completion("secret-invalid-json"));

    const result = await chat(request);
    expect(result).toMatchObject({ mode: "guided", draft: request.draft });
    expect(JSON.stringify(result)).not.toContain("secret-");
    expect(fetchMock.mock.calls.length).toBeGreaterThan(0);
    for (const [url] of fetchMock.mock.calls) expect(String(url)).toBe(endpoint);
  });

  it("не запускает генерацию после отмены запроса", async () => {
    const { chat } = await import("@/server/chat");
    expect(await chat(request, AbortSignal.abort())).toMatchObject({ mode: "guided", draft: request.draft });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("не переносит прошлые числа в бюджет, сохраняет нулевую ставку и известное название", async () => {
    const { chat } = await import("@/server/chat");
    fetchMock.mockResolvedValueOnce(completion(JSON.stringify({
      reply: "Уточните бюджет.", patch: { process: "Зарплата", budget: 800, hourlyCost: 0 },
    })));
    const messages = [...request.messages, { role: "user" as const, content: "Ставка 0 рублей." }];
    const result = await chat({ ...request, messages });
    expect(result.mode).toBe("llm");
    expect(result.draft).toMatchObject({ process: request.draft.process, budget: null, hourlyCost: 0 });
  });

  it("не принимает проценты KPI за объём и различает тысячи рублей", async () => {
    const { chat } = await import("@/server/chat");
    fetchMock.mockResolvedValueOnce(completion(JSON.stringify({
      reply: "Обсудим объём.", patch: { monthlyVolume: 95, budget: 150000, hourlyCost: 150 },
    })));
    const result = await chat({
      ...request, messages: [{ role: "user", content: "Цель 95% точности, бюджет 150 тыс. рублей." }],
    });
    expect(result.mode).toBe("llm");
    expect(result.draft).toMatchObject({ monthlyVolume: null, budget: 150000, hourlyCost: null });
  });

  it("не запускает облачные модели через локальный прокси", async () => {
    vi.stubEnv("OLLAMA_MODEL", "example:cloud");
    const { chat } = await import("@/server/chat");
    expect((await chat(request)).mode).toBe("guided");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
