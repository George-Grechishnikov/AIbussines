import "server-only";
import type { ChatResponse, Draft } from "@/shared/contracts";
import type { DraftPatch } from "./schemas";
import { DIAGNOSTIC_QUESTIONS } from "@/shared/diagnostic-fields";

export const QUESTIONS = DIAGNOSTIC_QUESTIONS;
export function missingFields(draft: Draft): string[] {
  return Object.keys(QUESTIONS).filter(key => {
    if (key.startsWith("readiness.")) return draft.readiness[key.slice(10) as keyof Draft["readiness"]] === null;
    return draft[key as Exclude<keyof Draft, "readiness">] === null;
  });
}
export function mergeDraft(draft: Draft, patch: DraftPatch): Draft {
  const updated: Draft = { ...draft, readiness: { ...draft.readiness } };
  for (const key of ["process", "monthlyVolume", "minutesPerItem", "hourlyCost", "budget"] as const) {
    const value = patch[key];
    if (value !== undefined && value !== null) Object.assign(updated, { [key]: value });
  }
  for (const key of Object.keys(draft.readiness) as (keyof Draft["readiness"])[]) {
    const value = patch.readiness?.[key];
    if (value !== undefined && value !== null) updated.readiness[key] = value;
  }
  return updated;
}
export function guidedResponse(draft: Draft): ChatResponse {
  const missing = missingFields(draft);
  return {
    reply: missing.length
      ? `Режим анкеты без LLM. ${QUESTIONS[missing[0] as keyof typeof QUESTIONS]} Внесите ответ в карточку процесса и продолжите.`
      : "Режим анкеты без LLM. Карточка заполнена. Проверьте и подтвердите исходные данные перед расчётом; прогнозные допущения задаются отдельно.",
    draft, missing, mode: "guided",
  };
}
