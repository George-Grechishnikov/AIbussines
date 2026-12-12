import type { AnalysisInput, AnalysisResult, Variant } from "../shared/contracts";
import type { assessReadiness } from "./readiness";
import { modelBaseline, modelScenarios } from "./scenarios";

type InvestmentStrategy = "automation" | "ai";

const strategyLabels: Record<InvestmentStrategy, string> = {
  automation: "Обычная автоматизация",
  ai: "Внедрение ИИ",
};

function assessInvestment(
  strategy: InvestmentStrategy,
  input: AnalysisInput,
  currentMonthlyLabor: number,
  readinessBlockers: string[],
) {
  const assumption = input[strategy];
  const scenarios = modelScenarios(currentMonthlyLabor, input.realizationFactor, assumption);
  const investmentBlockers: string[] = [];

  if (!assumption.qualityMeetsTarget) {
    investmentBlockers.push("Прогнозное качество ниже целевого.");
  }
  if (assumption.setupCost > input.budget) {
    investmentBlockers.push("Стартовые затраты превышают бюджет внедрения.");
  }
  if (scenarios.base.netYear <= 0) {
    investmentBlockers.push("В базовом сценарии чистый эффект за первые 12 месяцев нулевой или отрицательный.");
  }

  const reasons = [...readinessBlockers, ...investmentBlockers];
  const eligible = reasons.length === 0;
  if (eligible) {
    reasons.push("Подтверждены условия готовности. Вариант соответствует цели по качеству, укладывается в бюджет и даёт положительный прогноз на первый год.");
  }
  if (scenarios.conservative.netYear <= 0) {
    reasons.push("В консервативном сценарии есть риск нулевого или отрицательного эффекта за первый год.");
  }

  const variant = { strategy, ...scenarios, eligible, reasons };
  // Подготовка имеет смысл, если после устранения блокеров вариант можно рекомендовать.
  const needsPreparation = readinessBlockers.length > 0 && investmentBlockers.length === 0;
  return { variant, needsPreparation };
}

export function chooseStrategy(
  input: AnalysisInput,
  currentMonthlyLabor: number,
  readiness: ReturnType<typeof assessReadiness>,
): Pick<AnalysisResult, "variants" | "recommendation" | "reasons"> {
  const baseline: Variant = {
    strategy: "baseline",
    ...modelBaseline(),
    eligible: true,
    reasons: ["Текущий процесс служит точкой сравнения. Его стоимость труда указана отдельно."],
  };

  const automation = assessInvestment("automation", input, currentMonthlyLabor, readiness.commonBlockers);
  const ai = assessInvestment("ai", input, currentMonthlyLabor, readiness.aiBlockers);
  const investments = [automation.variant, ai.variant];
  const variants = [baseline, ...investments];
  const eligible = investments.filter(variant => variant.eligible);

  if (eligible.length > 0) {
    // Автоматизация идёт первой и сохраняет приоритет при равном эффекте.
    const selected = eligible.reduce((best, candidate) =>
      candidate.base.netYear > best.base.netYear ? candidate : best,
    );
    let comparison = "Это единственный вариант внедрения, который проходит все критерии.";
    if (eligible.length === 2) {
      comparison = automation.variant.base.netYear === ai.variant.base.netYear
        ? "Базовый эффект первого года одинаковый. Обычная автоматизация проще."
        : "У этого варианта выше прогнозный чистый эффект первого года.";
    }
    return { variants, recommendation: selected.strategy, reasons: [comparison, ...selected.reasons] };
  }

  const needsPreparation = automation.needsPreparation || ai.needsPreparation;
  const summary = needsPreparation
    ? "Сначала подтвердите условия готовности. При текущих допущениях после подготовки возможен положительный эффект первого года."
    : "Сохраните текущий процесс. Ни один вариант внедрения не проходит все критерии при текущих данных.";
  const details = investments.flatMap(variant => variant.reasons.map(
    reason => `${strategyLabels[variant.strategy]} — ${reason}`,
  ));
  return { variants, recommendation: needsPreparation ? "prepare" : "baseline", reasons: [summary, ...details] };
}
