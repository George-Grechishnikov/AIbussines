import { dataQuality } from '@/core/data-quality';
import { contractorEconomics } from '@/core/contractor-economics';
import "server-only";
import { breakEvenText } from "@/core/break-even";
import type { Effect } from "@/shared/effects";
import { matchContractors } from "@/core/matching";
import type { AnalysisInput, AnalysisResult, Passport, PassportResponse, Solution } from "@/shared/contracts";
import { formats, industries, metrics, tasks } from "@/shared/matching";
import type { MatchingResult, ProjectProfile } from "@/shared/matching";
import { demoContractors } from "./contractors";
import { runAnalysis } from "./analysis";
import { selectSolutions } from "./catalog";

const format = (value: number) => value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });

const effectUnits: Record<Effect["kind"], [string, string, string]> = {
  lostSales: ["Доля потерянных продаж", "%", "₽ маржи за продажу"],
  conversion: ["Конверсия в продажу", "%", "₽ маржи за продажу"],
  defects: ["Доля брака", "%", "₽ за единицу брака"],
  errors: ["Доля ошибок", "%", "₽ за ошибку"],
  waste: ["Доля списаний", "%", "₽ за случай списания"],
  downtime: ["Простой", "ч на операцию", "₽/ч"],
  distance: ["Пробег", "км на операцию", "₽/км"],
};

function effectKpi(effect: Effect, strategy: "ai" | "automation"): Passport["kpis"][number] {
  const [name, unit, price] = effectUnits[effect.kind];
  const measure = (value: number) => unit === "%" ? format(value * 100) + "%" : format(value) + " " + unit;
  return {
    name,
    baseline: measure(effect.baseline),
    target: measure(effect[strategy]) + (effect.estimated?.includes(strategy) ? " (сценарная гипотеза Росы)" : " (прогноз)"),
    verification: `Сравнить одинаковые объёмы до и после пилота. Проверить оценку в ${format(effect.unitValue)} ${price}. Изменение уже учтено в чистом эффекте.`,
  };
}

function contractorRequirements(project: ProjectProfile): string[] {
  const requirements = [
    `${industries[project.industry]}. Задача — ${tasks[project.task].toLowerCase()}.`,
    `Площадок для внедрения — ${project.sites}. Минимальный размер команды — ${project.minTeamSize} чел.`,
  ];
  if (project.allowedFormats.length) {
    requirements.push(`Допустимые исполнители — ${project.allowedFormats.map(key => formats[key]).join(", ")}.`);
  }
  if (project.requiredSkills.length) {
    requirements.push(`Обязательные компетенции — ${project.requiredSkills.join(", ")}.`);
  }
  if (project.requiredIntegrations.length) {
    requirements.push(`Обязательные интеграции — ${project.requiredIntegrations.join(", ")}.`);
  }
  if (project.requireProvenTarget) requirements.push("Подтвердить достижение целевого KPI на сопоставимом проекте.");
  if (project.requireIndustryExperience) requirements.push("Подтвердить опыт работы в отрасли заказчика.");
  if (project.requireSupport) requirements.push("Обеспечить техническую поддержку после внедрения.");
  if (project.critical) requirements.push("Согласовать план восстановления критического процесса при сбое.");
  if (project.deadlineDays !== null) requirements.push(`Срок реализации — до ${project.deadlineDays} дн.`);
  return requirements;
}

function projectKpi({ target }: ProjectProfile): Passport["kpis"][number] {
  const metric = metrics[target.metric];
  return {
    name: metric.label,
    baseline: "Замерить исходное значение до пилота.",
    target: `${metric.higherIsBetter ? "Не менее" : "Не более"} ${target.percent}%`,
    verification: "Согласовать методику и проверить достижение цели на контрольной выборке заказчика.",
  };
}

function contractorSolutions(matching: MatchingResult): Solution[] {
  return matching.matches.map(match => ({
    id: match.id,
    title: match.name,
    description: `${formats[match.format]} · ${format(match.setupPrice)} ₽ · совместимость ${format(match.score)}/100. Прогноз с учётом цены исполнителя — ${format(match.netYear)} ₽ за первый год.`,
    reason: match.reasons.join(" "),
    demo: true,
  }));
}

export function createPassport(
  input: AnalysisInput,
  project?: ProjectProfile,
  context?: { result: AnalysisResult; catalog: "marketplace" },
): PassportResponse {
  // Recalculate on the server. Client-provided results are never accepted.
  const result = context?.result ?? runAnalysis(input);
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
  const matching = project && !context ? matchContractors(project, strategy, input.budget, variant.base.netMonthly, demoContractors) : undefined;
  if (matching && project) {
    for (const match of matching.matches) {
      const contractor = demoContractors.find(item => item.id === match.id)!;
      Object.assign(match, contractorEconomics(input, project, strategy, contractor));
    }
  }
  const quality = input.sources ? dataQuality(input, result) : undefined;
  const nextSteps = [
    "Согласовать исходные данные, допущения и критерии качества с владельцем процесса.",
    "Уточнить стоимость интеграции и провести ограниченный пилот до масштабирования.",
  ];
  if (matching && matching.matches.length === 0) {
    nextSteps.unshift("В демо-каталоге нет подходящих исполнителей. Изучите причины исключения и расширьте поиск.");
  }
  return {
    passport: {
      title: `Предварительное ТЗ: ${input.process}`,
      goal: `${strategy === "ai" ? "Пилот внедрения ИИ" : "Пилот обычной автоматизации"} процесса «${input.process}». Проверить прогноз на согласованной тестовой выборке.`,
      estimatedBudget: assumption.setupCost,
      requirements: [
        ...(project ? contractorRequirements(project) : []),
        `Исходный объём: ${format(input.monthlyVolume)} операций в месяц; время: ${format(input.minutesPerItem)} мин/операцию.`,
        "Согласовать схему интеграции, права доступа и ответственного за процесс до начала пилота.",
        "До пилота согласовать репрезентативную обезличенную тестовую выборку и её размер. Использовать одинаковую выборку для сравнения до/после.",
        "Обеспечить ручную проверку спорных результатов, обработку ошибок и возврат к текущему процессу.",
        "Согласовать критерии качества и протокол приёмки с владельцем процесса.",
      ],
      kpis: [
        { name: "Время обработки операции", baseline: `${format(input.minutesPerItem)} мин`, target: `${format(targetMinutes)} мин (прогноз)`, verification: "Замерить среднее время на согласованной выборке до и после пилота, включая ручную проверку." },
        { name: "Качество результата", baseline: input.effects?.some(effect => effect.kind === "errors")
          ? "Проверить указанную долю ошибок на контрольной выборке."
          : "Исходная доля ошибок не измерена в этой модели; требуется замер.", target: "Предлагаемый критерий: качество не ниже текущего. Порог согласовать до пилота.", verification: "Ручная оценка одинаковой выборки по согласованному чеклисту; фиксировать ошибки и доработки." },
        { name: "Чистый месячный эффект", baseline: "Текущий процесс — точка сравнения.", target: `${format(variant.base.netMonthly)} ₽/месяц (прогноз Core)`, verification: "Сопоставить фактические затраты пилота и реализованное высвобождение труда. Прогноз не гарантирует денежной прибыли." },
        {
          name: "Порог окупаемости за 12 месяцев",
          baseline: `Внедрение — ${format(assumption.setupCost)} ₽, обслуживание — ${format(assumption.monthlyCost)} ₽ в месяц.`,
          target: breakEvenText(input, strategy),
          verification: "Сравните показатели до и после пилота при одинаковом объёме. За 12 месяцев экономия и дополнительная маржа должны покрыть внедрение и все регулярные расходы. При изменении цены пересчитайте порог.",
        },
        ...(input.effects ?? []).map(effect => effectKpi(effect, strategy)),
        ...(project ? [projectKpi(project)] : []),
      ],
      assumptions: [
        ...(quality ? [quality.summary, ...quality.detail, quality.sensitivity] : []),
        `Версия правил Core: ${result.rulesVersion}. Все показатели внедрения — прогнозные допущения.`,
        `Внедрение: ${format(assumption.setupCost)} ₽; регулярные расходы: ${format(assumption.monthlyCost)} ₽/месяц; бюджет пользователя: ${format(input.budget)} ₽.`,
        `Сокращение времени: ${format(variant.base.reduction * 100)}%; реализация экономического эффекта: ${format(input.realizationFactor * 100)}%.`,
        `Прогноз чистого эффекта первого года: ${format(variant.base.netYear)} ₽.`,
        ...(project ? ["Если цена внедрения у исполнителя отличается от расчётной, повторите анализ с уточнённой суммой."] : []),
        ...(input.effects ?? []).filter(effect => effect.estimated?.includes(strategy)).map(effect => {
          const basis = effect.kind === "conversion"
            ? "от разницы между текущей конверсией и 100%"
            : "от текущего значения показателя";
          return `${effectUnits[effect.kind][0]} — сценарная гипотеза Росы. Улучшение на 10%, 30% и 50% ${basis} в консервативном, базовом и оптимистичном сценариях соответственно. Проверьте гипотезу на пилоте.`;
        }),
        ...result.reasons,
      ],
      exclusions: [
        "Документ — черновик, не договор и не гарантированный результат.",
        ...(context ? [] : ["Платежи, регистрация, маркетплейс и промышленное внедрение не входят в MVP.",
          "Каталог демонстрационный; исполнители и эффективность решений не проверены."]),
      ],
    },
    solutions: matching ? contractorSolutions(matching) : context ? [] : selectSolutions(strategy, input.process),
    nextSteps,
    ...(matching ? { matching } : {}),
  };
}
