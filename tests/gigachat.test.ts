import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DRAFT, type ChatRequest } from "@/shared/contracts";

const authKey = Buffer.from("test-client:test-secret").toString("base64");
const request: ChatRequest = {
  messages: [{ role: "user", content: "Бюджет 0 рублей. Доступ к данным запрещён." }],
  draft: { ...EMPTY_DRAFT, monthlyVolume: 1000 },
};

function tokenResponse() {
  return Response.json({ access_token: "test-access-token", expires_at: Date.now() + 1_800_000 });
}

function completion(content: string, finishReason = "stop") {
  return Response.json({ choices: [{ finish_reason: finishReason, message: { role: "assistant", content } }] });
}

const validContent = JSON.stringify({
  reply: "Сколько минут занимает одна операция?",
  patch: { budget: 0, monthlyVolume: null, readiness: { dataAccessAllowed: false } },
});

describe("GigaChat — диагностика через chat()", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("LLM_PROVIDER", "gigachat");
    vi.stubEnv("LLM_MODE", "auto");
    vi.stubEnv("GIGACHAT_AUTH_KEY", authKey);
    vi.stubEnv("GIGACHAT_SCOPE", "GIGACHAT_API_PERS");
    vi.stubEnv("GIGACHAT_MODEL", "GigaChat");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("получает токен один раз и сохраняет ноль, отрицательный ответ и ранее известный объём", async () => {
    const { chat } = await import("@/server/chat");
    fetchMock.mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce(completion(validContent))
      .mockResolvedValueOnce(completion(validContent));

    const result = await chat(request);
    expect(result.mode).toBe("llm");
    expect(result.draft).toMatchObject({ budget: 0, monthlyVolume: 1000, readiness: { dataAccessAllowed: false } });
    expect(result.missing).not.toContain("budget");
    expect(result.missing).not.toContain("readiness.dataAccessAllowed");
    expect(JSON.stringify(result)).not.toContain(authKey);
    expect(JSON.stringify(result)).not.toContain("test-access-token");

    expect((await chat(request)).mode).toBe("llm");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [, auth] = fetchMock.mock.calls[0];
    expect(new Headers(auth?.headers).get("authorization")).toBe(`Basic ${authKey}`);
    expect(String(auth?.body)).toContain("scope=GIGACHAT_API_PERS");
    for (const [, options] of fetchMock.mock.calls.slice(1)) {
      expect(new Headers(options?.headers).get("authorization")).toBe("Bearer test-access-token");
      expect(JSON.parse(String(options?.body)).model).toBe("GigaChat");
    }
  });

  it.each([new TypeError("fetch failed"), new DOMException("late", "TimeoutError")])(
    "повторяет OAuth после временного сбоя: %s", async error => {
      const { chat } = await import("@/server/chat");
      fetchMock.mockRejectedValueOnce(error).mockResolvedValueOnce(tokenResponse())
        .mockResolvedValueOnce(completion(validContent));
      expect((await chat(request)).mode).toBe("llm");
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[0][1]?.signal).not.toBe(fetchMock.mock.calls[1][1]?.signal);
    },
  );

  it("ограничивает OAuth двумя попытками и не выводит ключи в журнал", async () => {
    const { chat } = await import("@/server/chat");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new TypeError(authKey));
    expect((await chat(request)).mode).toBe("guided");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith("[GigaChat]", expect.objectContaining({ stage: "oauth", reason: "network" }));
    expect(JSON.stringify(warn.mock.calls)).not.toContain(authKey);
  });

  it("принимает корректный JSON в блоке Markdown", async () => {
    const { chat } = await import("@/server/chat");
    fetchMock.mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce(completion("```json\n" + validContent + "\n```"));
    expect(await chat(request)).toMatchObject({ mode: "llm", draft: { budget: 0 } });
  });

  it.each([
    ["текст до блока", "Ответ: ```json\n" + validContent + "\n```", "stop"],
    ["недопустимое поле в блоке", '```json\n{"reply":"Да","patch":{"roi":7}}\n```', "stop"],
    ["невалидный JSON", "ответ", "stop"],
    ["посторонний ключ", JSON.stringify({ reply: "Ответ", patch: { roi: 42 } }), "stop"],
    ["обрезанный ответ", validContent, "length"],
  ])("возвращает исходную карточку в режиме анкеты при ошибке — %s", async (_, content, reason) => {
    const { chat } = await import("@/server/chat");
    fetchMock.mockResolvedValueOnce(tokenResponse()).mockResolvedValueOnce(completion(content, reason));
    expect(await chat(request)).toMatchObject({ mode: "guided", draft: request.draft });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("при отказе OAuth не передаёт содержимое ошибки в чат", async () => {
    const { chat } = await import("@/server/chat");
    fetchMock.mockResolvedValueOnce(new Response("private-error", { status: 401 }));
    const result = await chat(request);
    expect(result.mode).toBe("guided");
    expect(JSON.stringify(result)).not.toContain("private-error");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([["LLM_MODE", "guided"], ["GIGACHAT_AUTH_KEY", ""]])(
    "пропускает сетевые вызовы при %s=%s", async (key, value) => {
      vi.stubEnv(key, value);
      const { chat } = await import("@/server/chat");
      expect(await chat(request)).toMatchObject({ mode: "guided", draft: request.draft });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("пропускает OAuth при отмене до начала запроса", async () => {
    const { chat } = await import("@/server/chat");
    expect((await chat(request, AbortSignal.abort())).mode).toBe("guided");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("отменяет активный запрос к модели при отключении клиента", async () => {
    const { chat } = await import("@/server/chat");
    const controller = new AbortController();
    fetchMock.mockResolvedValueOnce(tokenResponse()).mockImplementationOnce(async (_, options) => {
      controller.abort();
      options?.signal?.throwIfAborted();
      return completion(validContent);
    });
    expect((await chat(request, controller.signal)).mode).toBe("guided");
    expect(fetchMock.mock.calls[1][1]?.signal?.aborted).toBe(true);
  });
});
