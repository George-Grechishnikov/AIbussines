import type { Effect } from "../shared/effects";
import type { AnalysisInput, Assumption, Scenario } from "../shared/contracts";

const MINUTES_PER_HOUR = 60;
const MONTHS_PER_YEAR = 12;

export function calculateCurrentMonthlyLabor(input: AnalysisInput): number {
  const labor = input.monthlyVolume * input.minutesPerItem / MINUTES_PER_HOUR * input.hourlyCost;
  if (!Number.isFinite(labor)) {
    throw new Error("Текущая стоимость труда выходит за числовой диапазон.");
  }
  return labor;
}

export function calculateEconomics(
  currentMonthlyLabor: number,
  realizationFactor: number,
  assumption: Assumption,
  reduction: number,
  extraMonthly = 0,
): Scenario {
  const grossMonthly = currentMonthlyLabor * reduction * realizationFactor + extraMonthly;
  const netMonthly = grossMonthly - assumption.monthlyCost;
  const netYear = netMonthly * MONTHS_PER_YEAR - assumption.setupCost;

  const totalYearCost = assumption.setupCost + assumption.monthlyCost * MONTHS_PER_YEAR;
  const roi = totalYearCost === 0 ? null : netYear / totalYearCost * 100;
  const paybackMonths = netMonthly > 0 ? assumption.setupCost / netMonthly : null;

  const calculatedValues = [grossMonthly, netMonthly, netYear, totalYearCost, roi, paybackMonths];
  if (calculatedValues.some(value => value !== null && !Number.isFinite(value))) {
    throw new Error("Экономические показатели выходят за числовой диапазон.");
  }

  return { reduction, grossMonthly, netMonthly, netYear, roi, paybackMonths };
}


// Изменение маржи или потерь на одну операцию. Отрицательный эффект сохраняем.
export function effectPerItem(effect: Effect, strategy: "automation" | "ai") {
  const change = effect.kind === "conversion"
    ? effect[strategy] - effect.baseline
    : effect.baseline - effect[strategy];
  return change * effect.unitValue;
}
