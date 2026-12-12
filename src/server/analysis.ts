import "server-only";
import { analyze } from "@/core";
import type { AnalysisInput, AnalysisResult } from "@/shared/contracts";
import { ApiFailure } from "./http";
import { analysisResultSchema } from "./schemas";

export function runAnalysis(input: AnalysisInput): AnalysisResult {
  try { return analysisResultSchema.parse(analyze(input)); }
  catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "CORE_UNAVAILABLE") {
      throw new ApiFailure(503, "CORE_UNAVAILABLE", "Диагностика работает. Расчёт станет доступен после подключения ядра.");
    }
    throw new ApiFailure(500, "ANALYSIS_FAILED", "Не удалось выполнить анализ. Проверьте подключение расчётного ядра.");
  }
}
