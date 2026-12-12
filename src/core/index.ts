import type { AnalysisInput, AnalysisResult } from "../shared/contracts";
import { chooseStrategy } from "./decision";
import { calculateCurrentMonthlyLabor } from "./economics";
import { assessReadiness } from "./readiness";
import { validateAnalysisInput } from "./validation";

export function analyze(input: AnalysisInput): AnalysisResult {
  validateAnalysisInput(input);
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
