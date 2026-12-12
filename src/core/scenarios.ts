import type { Assumption, Scenario } from "../shared/contracts";
import { calculateEconomics } from "./economics";

const REDUCTION_STEP = 0.15;

export function modelScenarios(
  currentMonthlyLabor: number,
  realizationFactor: number,
  assumption: Assumption,
) {
  const { timeReduction } = assumption;

  return {
    conservative: calculateEconomics(
      currentMonthlyLabor, realizationFactor, assumption, Math.max(0, timeReduction - REDUCTION_STEP),
    ),
    base: calculateEconomics(currentMonthlyLabor, realizationFactor, assumption, timeReduction),
    optimistic: calculateEconomics(
      currentMonthlyLabor, realizationFactor, assumption, Math.min(1, timeReduction + REDUCTION_STEP),
    ),
  };
}

function unchangedScenario(): Scenario {
  return {
    reduction: 0,
    grossMonthly: 0,
    netMonthly: 0,
    netYear: 0,
    roi: null,
    paybackMonths: null,
  };
}

export function modelBaseline() {
  return {
    conservative: unchangedScenario(),
    base: unchangedScenario(),
    optimistic: unchangedScenario(),
  };
}
