import type { ChatMarketplaceResponse, CreateMarketplacePassport } from "./marketplace";
import type {
  AnalyzeRequest, AnalyzeResponse, ChatRequest, ChatResponse, PassportRequest, PassportResponse,
} from "./contracts";

/** Safe to import into client components. Contains no server modules or environment variables. */
export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 0,
    public readonly retryAfterSeconds: number | null = null,
  ) { super(message); this.name = "ApiClientError"; }
}
export type RequestOptions = { signal?: AbortSignal };
type ClientOptions = { baseUrl?: string; timeoutMs?: number; fetcher?: typeof fetch };

function retryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : null;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createApiClient({ baseUrl = "", timeoutMs, fetcher }: ClientOptions = {}) {
  if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs <= 0)) throw new RangeError("timeoutMs must be positive");
  const base = baseUrl.replace(/\/$/, "");
  async function post<T>(path: string, body: unknown, options: RequestOptions = {}): Promise<T> {
    const controller = new AbortController();
    let timedOut = false;
    const cancel = () => controller.abort();
    if (options.signal?.aborted) throw new DOMException("Запрос отменён", "AbortError");
    options.signal?.addEventListener("abort", cancel, { once: true });
    const profileChat = path === "/api/chat" && isRecord(body) && body.projectDraft !== undefined;
    const localChat = path === "/api/chat" && process.env.NEXT_PUBLIC_OLLAMA_CPU === "1";
    const defaultTimeout = localChat ? 130_000 : (profileChat ? 30_000 : 15_000);
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs ?? defaultTimeout);
    try {
      const response = await (fetcher ?? globalThis.fetch)(`${base}${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal, cache: "no-store",
      });
      let payload: unknown;
      try { payload = await response.json(); }
      catch (error) {
        if (controller.signal.aborted) throw error;
        throw new ApiClientError("INVALID_RESPONSE", "Сервер вернул некорректный ответ.", response.status);
      }
      if (!response.ok) {
        const error = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
        throw new ApiClientError(
          typeof error?.code === "string" ? error.code : "HTTP_ERROR",
          typeof error?.message === "string" ? error.message : "Не удалось выполнить запрос.",
          response.status, retryAfter(response.headers.get("Retry-After")),
        );
      }
      if (!isRecord(payload) || "error" in payload) {
        throw new ApiClientError("INVALID_RESPONSE", "Сервер вернул некорректный ответ.", response.status);
      }
      // The server validates the data with Zod; response types follow the shared contract.
      return payload as T;
    } catch (error) {
      if (options.signal?.aborted) throw new DOMException("Запрос отменён", "AbortError");
      if (timedOut) throw new ApiClientError("TIMEOUT", "Сервер не ответил вовремя. Повторите запрос.");
      if (error instanceof ApiClientError) throw error;
      throw new ApiClientError("NETWORK_ERROR", "Не удалось связаться с сервером.");
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", cancel);
    }
  }
  return {
    chat: (request: ChatRequest, options?: RequestOptions) => post<ChatResponse>("/api/chat", request, options),
    analyze: (request: AnalyzeRequest, options?: RequestOptions) => post<AnalyzeResponse>("/api/analyze", request, options),
    passport: (request: PassportRequest, options?: RequestOptions) => post<PassportResponse>("/api/passport", request, options),
    chatPassport: (request: PassportRequest, options?: RequestOptions) => post<PassportResponse>("/api/marketplace/chat-passport", request, options),
    chatMatches: (request: CreateMarketplacePassport, options?: RequestOptions) => post<ChatMarketplaceResponse>("/api/marketplace/chat-matches", request, options),
  };
}

export const apiClient = createApiClient();
