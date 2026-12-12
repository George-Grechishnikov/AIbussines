import "server-only";
import type { ChatRequest, ChatResponse } from "@/shared/contracts";
import { guidedResponse, mergeDraft, missingFields } from "./diagnostic";
import { yandexCompletion } from "./yandex";

export async function chat(request: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
  if (!request.messages.length || request.messages.at(-1)?.role !== "user") return guidedResponse(request.draft);
  const completion = await yandexCompletion(request, signal);
  if (!completion) return guidedResponse(request.draft);
  const draft = mergeDraft(request.draft, completion.patch);
  return { reply: completion.reply, draft, missing: missingFields(draft), mode: "llm" };
}
