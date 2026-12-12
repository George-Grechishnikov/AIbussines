import { validEffects } from "../shared/effects";
import type { AnalysisInput, Assumption } from "../shared/contracts";

// Допустимые диапазоны совпадают с analysisInputSchema на границе API.
const MAX_MONEY = 1_000_000_000;

function requireNumberInRange(value: number, field: string, max: number) {
  if (!Number.isFinite(value) || value < 0 || value > max) {
    throw new Error(`${field} должно быть конечным числом от 0 до ${max}.`);
  }
}

function validateAssumption(assumption: Assumption, strategy: "automation" | "ai") {
  if (!assumption) {
    throw new Error(`Нужны допущения для ${strategy}.`);
  }

  requireNumberInRange(assumption.setupCost, `${strategy}.setupCost`, MAX_MONEY);
  requireNumberInRange(assumption.monthlyCost, `${strategy}.monthlyCost`, MAX_MONEY);
  requireNumberInRange(assumption.timeReduction, `${strategy}.timeReduction`, 1);
  if (typeof assumption.qualityMeetsTarget !== "boolean") {
    throw new Error(`${strategy}.qualityMeetsTarget должно быть true или false.`);
  }
}

export function validateAnalysisInput(input: AnalysisInput) {
  if (typeof input?.process !== "string" || input.process.trim().length === 0 || input.process.trim().length > 300) {
    throw new Error("process должно содержать от 1 до 300 символов.");
  }

  if (input.effects !== undefined && (!Array.isArray(input.effects) || !validEffects(input.effects))) {
    throw new Error("Проверьте значения и пересечения отраслевых эффектов.");
  }
  requireNumberInRange(input.monthlyVolume, "monthlyVolume", 10_000_000);
  if (!Number.isInteger(input.monthlyVolume)) {
    throw new Error("monthlyVolume должно быть целым числом.");
  }

  requireNumberInRange(input.minutesPerItem, "minutesPerItem", 1440);
  requireNumberInRange(input.hourlyCost, "hourlyCost", MAX_MONEY);
  requireNumberInRange(input.budget, "budget", MAX_MONEY);
  requireNumberInRange(input.realizationFactor, "realizationFactor", 1);
  validateAssumption(input.automation, "automation");
  validateAssumption(input.ai, "ai");
}
