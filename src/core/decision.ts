import { breakEvenText } from './break-even';
import { effectPerItem } from "./economics";
import type { AnalysisInput, AnalysisResult, Variant } from "../shared/contracts";
import type { assessReadiness } from "./readiness";
import { effectLabels, estimateLevel } from "../shared/effects";
import { modelBaseline, modelScenarios } from "./scenarios";

type InvestmentStrategy = "automation" | "ai";

const strategyLabels: Record<InvestmentStrategy, string> = {
  automation: "Обычная автоматизация",
  ai: "Внедрение ИИ",
};

const amountFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });

function rubles(amount: number) {
  return `${amountFormat.format(amount)} ₽`;
}

// Ищем первый целый объём с положительным результатом в диапазоне API.
function minimumVolume(input: AnalysisInput, strategy: InvestmentStrategy, extraPerItem: number) {
  const plan = input[strategy];
  function profitable(volume: number) {
    const labor = volume * input.minutesPerItem / 60 * input.hourlyCost;
    const gross = labor * plan.timeReduction * input.realizationFactor + volume * extraPerItem;
    return (gross - plan.monthlyCost) * 12 > plan.setupCost;
  }
  let low = 1;
  let high = 10_000_000;
  if (!profitable(high)) return null;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (profitable(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

function assessInvestment(
  strategy: InvestmentStrategy,
  input: AnalysisInput,
  currentMonthlyLabor: number,
  readinessBlockers: string[],
) {
  const assumption = input[strategy];
  const contributions = (input.effects ?? []).map(effect => {
    return { label: effectLabels[effect.kind], perItem: effectPerItem(effect, strategy) };
  });
  const extraPerItem = contributions.reduce((sum, item) => sum + item.perItem, 0);
  const estimated = input.effects?.filter(effect => effect.estimated?.includes(strategy)) ?? [];
  function scenarioExtra(share: number) {
    let perItem = extraPerItem;
    for (const effect of estimated) {
      const level = estimateLevel(effect.kind, effect.baseline, share);
      perItem += effectPerItem({ ...effect, [strategy]: level }, strategy) - effectPerItem(effect, strategy);
    }
    return perItem * input.monthlyVolume;
  }
  const scenarios = modelScenarios(
    currentMonthlyLabor, input.realizationFactor, assumption, extraPerItem * input.monthlyVolume,
    scenarioExtra(0.1), scenarioExtra(0.5),
  );
  const meetsQuality = assumption.qualityMeetsTarget;
  const withinBudget = assumption.setupCost <= input.budget;
  const profitable = scenarios.base.netYear > 0;
  const ready = readinessBlockers.length === 0;
  const financiallyViable = withinBudget && profitable;
  const eligible = ready && meetsQuality && financiallyViable;
  const reasons = [...readinessBlockers];

  if (!meetsQuality) {
    reasons.push("Прогнозное качество ниже целевого.");
  }
  if (!withinBudget) {
    reasons.push(`Стартовые затраты превышают бюджет внедрения на ${rubles(assumption.setupCost - input.budget)}.`);
  }
  if (!profitable) {
    reasons.push("В базовом сценарии чистый эффект за первые 12 месяцев нулевой или отрицательный.");
  }

  if (eligible) {
    reasons.push(`Прогнозный чистый эффект первого года составляет ${rubles(scenarios.base.netYear)}.`);
    if (scenarios.base.paybackMonths !== null) {
      reasons.push(`Прогнозный срок окупаемости в месяцах составляет ${amountFormat.format(scenarios.base.paybackMonths)}.`);
    }
  }
  if (scenarios.conservative.netYear <= 0) {
    reasons.push(`В консервативном сценарии эффект первого года составляет ${rubles(scenarios.conservative.netYear)}. Вариант рискует не окупиться за первый год.`);
  }

  for (const item of contributions) {
    reasons.push(`${item.label} — ${rubles(item.perItem * input.monthlyVolume)} в месяц.`);
  }
  reasons.push(breakEvenText(input, strategy));
  if (estimated.length) reasons.push('Гипотеза для неизвестного прогноза — 10%, 30% и 50% от доступного улучшения. Проверьте на пилоте.');
  const firstProfitableVolume = minimumVolume(input, strategy, extraPerItem);
  const variant = { strategy, ...scenarios, eligible, reasons, firstProfitableVolume };
  // Подготовка имеет смысл, если после устранения блокеров вариант можно рекомендовать.
  const needsPreparation = !ready && meetsQuality && financiallyViable;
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
    const alternative = selected.strategy === "automation" ? ai.variant : automation.variant;
    const reasons = [...selected.reasons];
    if (!alternative.eligible) {
      reasons.push(...alternative.reasons.map(reason => `${strategyLabels[alternative.strategy]} — ${reason}`));
    } else {
      const difference = selected.base.netYear - alternative.base.netYear;
      reasons.unshift(difference === 0
        ? "Базовый эффект первого года одинаковый. Обычная автоматизация проще."
        : `Выбранный вариант даёт на ${rubles(difference)} больше чистого эффекта за первый год.`);
    }
    return { variants, recommendation: selected.strategy, reasons };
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
