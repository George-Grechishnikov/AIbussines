import type { AnalysisInput, Assumption, Scenario } from "../shared/contracts";

const MINUTES_PER_HOUR = 60;
const MONTHS_PER_YEAR = 12;

function requireNonnegativeNumber(value: number, field: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${field} должно быть конечным числом от 0.`);
  }
}

function requireFraction(value: number, field: string) {
  requireNonnegativeNumber(value, field);
  if (value > 1) {
    throw new Error(`${field} должно быть в диапазоне от 0 до 1.`);
  }
}

function validateAssumption(assumption: Assumption, strategy: "automation" | "ai") {
  if (!assumption) {
    throw new Error(`Нужны допущения для ${strategy}.`);
  }

  requireNonnegativeNumber(assumption.setupCost, `${strategy}.setupCost`);
  requireNonnegativeNumber(assumption.monthlyCost, `${strategy}.monthlyCost`);
  requireFraction(assumption.timeReduction, `${strategy}.timeReduction`);
  if (typeof assumption.qualityMeetsTarget !== "boolean") {
    throw new Error(`${strategy}.qualityMeetsTarget должно быть true или false.`);
  }
}

export function validateEconomicInput(input: AnalysisInput) {
  requireNonnegativeNumber(input.monthlyVolume, "monthlyVolume");
  requireNonnegativeNumber(input.minutesPerItem, "minutesPerItem");
  requireNonnegativeNumber(input.hourlyCost, "hourlyCost");
  requireNonnegativeNumber(input.budget, "budget");
  requireFraction(input.realizationFactor, "realizationFactor");
  validateAssumption(input.automation, "automation");
  validateAssumption(input.ai, "ai");
}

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
): Scenario {
  const grossMonthly = currentMonthlyLabor * reduction * realizationFactor;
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
