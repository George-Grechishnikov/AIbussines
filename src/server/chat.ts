import "server-only";
import type { ChatRequest, ChatResponse } from "@/shared/contracts";
import { guidedResponse, mergeDraft, missingFields } from "./diagnostic";
import { gigachatCompletion } from "./gigachat";
import { yandexCompletion } from "./yandex";

export async function chat(request: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
  if (!request.messages.length || request.messages.at(-1)?.role !== "user") return guidedResponse(request.draft);
  const provider = process.env.LLM_PROVIDER ?? "yandex";
  if ((process.env.LLM_MODE ?? "auto") !== "auto") return guidedResponse(request.draft);
  if (provider !== "gigachat" && provider !== "yandex") return guidedResponse(request.draft);
  const complete = provider === "gigachat" ? gigachatCompletion : yandexCompletion;
  const completion = await complete(request, signal);
  if (!completion) return guidedResponse(request.draft);
  const draft = mergeDraft(request.draft, completion.patch);
  return { reply: completion.reply, draft, missing: missingFields(draft), mode: "llm" };
}
