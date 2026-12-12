import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ChatRequest } from "@/shared/contracts";
import { readJsonBody } from "./http";
import { diagnosticPrompt } from "./prompt";
import { llmResponseSchema } from "./schemas";

const configSchema = z.object({
  GIGACHAT_AUTH_KEY: z.string().trim().min(1),
  GIGACHAT_SCOPE: z.enum(["GIGACHAT_API_PERS", "GIGACHAT_API_B2B", "GIGACHAT_API_CORP"])
    .default("GIGACHAT_API_PERS"),
  GIGACHAT_MODEL: z.string().trim().min(1).default("GigaChat"),
});

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_at: z.number().int().positive(),
});
const completionSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.literal("stop"),
    message: z.object({ content: z.string().min(1).max(16_000) }),
  })).min(1),
});

type Config = z.infer<typeof configSchema>;
type Token = z.infer<typeof tokenSchema>;
let cached: { key: string; scope: string; token: Token } | undefined;

// В журнал попадают только этап, категория и код HTTP. Тело ответа и
// исключения могут содержать ключи, сообщения или персональные данные.
function report(stage: "config" | "oauth" | "completion" | "validation", reason: string, status?: number) {
  console.warn("[GigaChat]", { stage, reason, status });
}

function failureReason(error: unknown, signal: AbortSignal) {
  if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) return "timeout";
  if (error instanceof TypeError) return "network";
  return "invalid_response";
}

async function requestToken(config: Config, signal: AbortSignal) {
  const { GIGACHAT_AUTH_KEY: key, GIGACHAT_SCOPE: scope } = config;
  if (cached?.key === key && cached.scope === scope && cached.token.expires_at > Date.now() + 60_000) {
    return cached.token;
  }

  const response = await fetch("https://ngw.devices.sberbank.ru:9443/api/v2/oauth", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: {
      Authorization: `Basic ${key}`,
      RqUID: randomUUID(),
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ scope }).toString(),
  });
  if (!response.ok) {
    report("oauth", "http", response.status);
    await response.body?.cancel();
    return null;
  }
  const token = tokenSchema.parse(await readJsonBody(response.body));
  if (token.expires_at <= Date.now()) {
    report("oauth", "expired");
    return null;
  }
  cached = { key, scope, token };
  return token;
}

// Повторяем только получение токена. Повтор генерации может дважды
// израсходовать квоту, если ответ потерялся после обработки сообщения.
async function getToken(config: Config, signal: AbortSignal, attemptMs: number) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) return null;
    const attemptSignal = AbortSignal.any([signal, AbortSignal.timeout(attemptMs)]);
    try {
      return await requestToken(config, attemptSignal);
    } catch (error) {
      if (signal.aborted) return null;
      const reason = failureReason(error, attemptSignal);
      report("oauth", reason);
      if (reason !== "network" && reason !== "timeout") return null;
    }
  }
  return null;
}

function parseContent(content: string) {
  // Принимаем один целый блок Markdown. Любой текст вне блока отклоняется.
  const text = content.trim();
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]+?)\r?\n```$/i.exec(text);
  return llmResponseSchema.parse(JSON.parse(fenced?.[1] ?? text));
}

export async function gigachatCompletion(request: ChatRequest, clientSignal?: AbortSignal) {
  const config = configSchema.safeParse(process.env);
  if (clientSignal?.aborted) return null;
  if (!config.success) {
    report("config", "missing_or_invalid");
    return null;
  }

  // Авторизация и генерация делят общий лимит времени одного хода.
  const timeout = AbortSignal.timeout(request.projectDraft ? 25_000 : 12_000);
  const signal = clientSignal ? AbortSignal.any([clientSignal, timeout]) : timeout;
  const token = await getToken(config.data, signal, request.projectDraft ? 5_000 : 3_000);
  if (!token || signal.aborted) return null;

  let stage: "completion" | "validation" = "completion";
  try {
    const response = await fetch("https://api.giga.chat/v1/chat/completions", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal,
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.data.GIGACHAT_MODEL,
        temperature: 0.2,
        max_tokens: 700,
        stream: false,
        messages: [
          { role: "system", content: diagnosticPrompt(request) },
          { role: "user", content: JSON.stringify({ kind: "current_draft_data", draft: request.draft, projectDraft: request.projectDraft }) },
          ...request.messages.slice(-12),
        ],
      }),
    });
    if (!response.ok) {
      report("completion", "http", response.status);
      if (response.status === 401 && cached?.token === token) cached = undefined;
      await response.body?.cancel();
      return null;
    }
    const result = completionSchema.parse(await readJsonBody(response.body));
    stage = "validation";
    return parseContent(result.choices[0].message.content);
  } catch (error) {
    if (!clientSignal?.aborted) report(stage, failureReason(error, signal));
    return null;
  }
}
