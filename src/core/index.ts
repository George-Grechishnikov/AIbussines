import type { AnalysisInput, AnalysisResult } from "../shared/contracts";
import { chooseStrategy } from "./decision";
import { calculateCurrentMonthlyLabor, validateEconomicInput } from "./economics";
import { assessReadiness } from "./readiness";

export function analyze(input: AnalysisInput): AnalysisResult {
  validateEconomicInput(input);
  const currentMonthlyLabor = calculateCurrentMonthlyLabor(input);
  const readiness = assessReadiness(input.readiness);
  const decision = chooseStrategy(input, currentMonthlyLabor, readiness);

  return {
    rulesVersion: "mvp-1",
    currentMonthlyLabor,
    readinessScore: readiness.score,
    readinessKnownWeight: readiness.knownWeight,
    readinessMissing: readiness.missing,
    blockers: readiness.commonBlockers,
    ...decision,
  };
}
