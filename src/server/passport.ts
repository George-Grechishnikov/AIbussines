import "server-only";
import type { AnalysisInput, PassportResponse } from "@/shared/contracts";
import { runAnalysis } from "./analysis";
import { selectSolutions } from "./catalog";

const format = (value: number) => value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
export function createPassport(input: AnalysisInput): PassportResponse {
  // Recalculate on the server. Client-provided results are never accepted.
  const result = runAnalysis(input);
  if (result.recommendation === "baseline" || result.recommendation === "prepare") {
    return { passport: null, solutions: [], nextSteps: [...new Set([
      ...result.reasons, ...result.blockers,
      result.recommendation === "prepare" ? "Уточнить неизвестные условия готовности и устранить блокеры, затем повторить анализ." : "Сохранить текущий процесс; повторить анализ при изменении объёма, бюджета или затрат.",
    ])] };
  }
  const strategy = result.recommendation;
  const variant = result.variants.find(item => item.strategy === strategy)!;
  const assumption = input[strategy];
  // Template KPI only; economic calculations remain entirely inside Core.
  const targetMinutes = input.minutesPerItem * (1 - variant.base.reduction);
  return {
    passport: {
      title: `Предварительное ТЗ: ${input.process}`,
      goal: `${strategy === "ai" ? "Пилот внедрения ИИ" : "Пилот обычной автоматизации"} процесса «${input.process}». Проверить прогноз на согласованной тестовой выборке.`,
      estimatedBudget: assumption.setupCost,
      requirements: [
        `Исходный объём: ${format(input.monthlyVolume)} операций в месяц; время: ${format(input.minutesPerItem)} мин/операцию.`,
        "Согласовать схему интеграции, права доступа и ответственного за процесс до начала пилота.",
        "До пилота согласовать репрезентативную обезличенную тестовую выборку и её размер. Использовать одинаковую выборку для сравнения до/после.",
        "Обеспечить ручную проверку спорных результатов, обработку ошибок и возврат к текущему процессу.",
        "Согласовать критерии качества и протокол приёмки с владельцем процесса.",
      ],
      kpis: [
        { name: "Время обработки операции", baseline: `${format(input.minutesPerItem)} мин`, target: `${format(targetMinutes)} мин (прогноз)`, verification: "Замерить среднее время на согласованной выборке до и после пилота, включая ручную проверку." },
        { name: "Качество результата", baseline: "Исходная доля ошибок не измерена в этой модели; требуется замер.", target: "Предлагаемый критерий: качество не ниже текущего. Порог согласовать до пилота.", verification: "Ручная оценка одинаковой выборки по согласованному чеклисту; фиксировать ошибки и доработки." },
        { name: "Чистый месячный эффект", baseline: "Текущий процесс — точка сравнения.", target: `${format(variant.base.netMonthly)} ₽/месяц (прогноз Core)`, verification: "Сопоставить фактические затраты пилота и реализованное высвобождение труда. Прогноз не гарантирует денежной прибыли." },
      ],
      assumptions: [
        `Версия правил Core: ${result.rulesVersion}. Все показатели внедрения — прогнозные допущения.`,
        `Внедрение: ${format(assumption.setupCost)} ₽; регулярные расходы: ${format(assumption.monthlyCost)} ₽/месяц; бюджет пользователя: ${format(input.budget)} ₽.`,
        `Сокращение времени: ${format(variant.base.reduction * 100)}%; реализация экономического эффекта: ${format(input.realizationFactor * 100)}%.`,
        `Прогноз чистого эффекта первого года: ${format(variant.base.netYear)} ₽.`,
        ...result.reasons,
      ],
      exclusions: ["Документ — черновик, не договор и не гарантированный результат.", "Платежи, регистрация, маркетплейс и промышленное внедрение не входят в MVP.", "Каталог демонстрационный; исполнители и эффективность решений не проверены."],
    },
    solutions: selectSolutions(strategy, input.process),
    nextSteps: ["Согласовать исходные данные, допущения и критерии качества с владельцем процесса.", "Уточнить стоимость интеграции и провести ограниченный пилот до масштабирования."],
  };
}
