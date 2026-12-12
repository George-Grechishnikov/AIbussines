import type { AnalysisInput, AnalysisResult } from "@/shared/contracts";

/** Integration placeholder only. Core owner replaces this file with the real pure implementation. */
export function analyze(input: AnalysisInput): AnalysisResult {
  void input;
  throw Object.assign(new Error("AI Vector Core is not integrated"), { code: "CORE_UNAVAILABLE" });
}
