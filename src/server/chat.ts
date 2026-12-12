import "server-only";
import type { ChatRequest, ChatResponse } from "@/shared/contracts";
import { tasks, type Task } from "@/shared/matching";
import { guidedResponse, mergeDraft, missingFields } from "./diagnostic";
import { supportedRequirements, withProject } from "./project-diagnostic";
import { gigachatCompletion } from "./gigachat";
import { ollamaCompletion } from "./ollama";
import { yandexCompletion } from "./yandex";

export async function chat(request: ChatRequest, signal?: AbortSignal): Promise<ChatResponse> {
  const fallback = () => withProject(guidedResponse(request.draft), request.projectDraft);
  if (!request.messages.length || request.messages.at(-1)?.role !== "user") return fallback();
  const provider = process.env.LLM_PROVIDER ?? "yandex";
  if ((process.env.LLM_MODE ?? "auto") !== "auto") return fallback();
  if (provider !== "gigachat" && provider !== "yandex" && provider !== "ollama") return fallback();
  const complete = { gigachat: gigachatCompletion, yandex: yandexCompletion, ollama: ollamaCompletion }[provider];
  const completion = await complete(request, signal);
  if (!completion) return fallback();
  const draft = mergeDraft(request.draft, completion.patch);
  // Иногда модель возвращает код задачи вместо русского названия процесса.
  if (draft.process && Object.hasOwn(tasks, draft.process)) {
    draft.process = tasks[draft.process as Task];
  }
  return withProject(
    { reply: completion.reply, draft, missing: missingFields(draft), mode: "llm" },
    request.projectDraft,
    supportedRequirements(completion.projectPatch, completion.evidence, request.messages.at(-1)!.content),
  );
}
