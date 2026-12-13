import { formats, metrics, taskMetrics } from "../shared/matching";
import type { Contractor, ContractorRanking, Format, MatchingResult, ProjectProfile, Target } from "../shared/matching";

type Implementation = "automation" | "ai";

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function assessComplexity(project: ProjectProfile) {
  const integrations = new Set(project.requiredIntegrations.map(normalize)).size;
  const skills = new Set(project.requiredSkills.map(normalize)).size;
  const dataPoints = { low: 0, medium: 8, high: 15 };

  // Экспертная шкала MVP. Только явное требование заказчика ограничивает формат.
  const complexity = Math.min(20, integrations * 10)
    + dataPoints[project.dataComplexity]
    + Math.min(20, skills * 5)
    + (project.critical ? 15 : 0)
    + (project.sites > 1 ? 10 : 0)
    + (project.requireSupport ? 10 : 0)
    + (project.deadlineDays !== null && project.deadlineDays <= 30 ? 10 : 0);

  let suggestedFormat: Format = "individual";
  if (complexity > 80) suggestedFormat = "integrator";
  else if (complexity > 60) suggestedFormat = "studio";
  else if (complexity > 20) suggestedFormat = "team";
  return { complexity, suggestedFormat };
}

function missingRequirements(required: string[], available: string[]) {
  const known = new Set(available.map(normalize));
  return required.filter(item => !known.has(normalize(item)));
}

function checkRequirements(
  project: ProjectProfile,
  strategy: Implementation,
  budget: number,
  contractor: Contractor,
) {
  const reasons: string[] = [];
  if (!contractor.strategies.includes(strategy)) reasons.push("Исполнитель не внедряет выбранную стратегию.");
  if (!contractor.tasks.includes(project.task)) reasons.push("Задача вне специализации исполнителя.");
  if (project.allowedFormats.length && !project.allowedFormats.includes(contractor.format)) {
    reasons.push("Формат исполнителя не соответствует требованиям.");
  }
  if (contractor.availablePeople === null || contractor.availablePeople < project.minTeamSize) {
    reasons.push("Требуемый состав команды не подтверждён.");
  }
  if (contractor.setupPrice === null || contractor.setupPrice > budget) {
    reasons.push("Нет подтверждённой цены в пределах бюджета.");
  }
  if (project.requireSupport && contractor.support !== true) reasons.push("Поддержка не подтверждена.");
  if (project.deadlineDays !== null &&
      (contractor.deliveryDays === null || contractor.deliveryDays > project.deadlineDays)) {
    reasons.push("Срок выполнения не подтверждён или превышает допустимый.");
  }

  const skills = missingRequirements(project.requiredSkills, contractor.skills);
  const integrations = missingRequirements(project.requiredIntegrations, contractor.integrations);
  if (skills.length) reasons.push(`Нужны компетенции — ${skills.join(", ")}.`);
  if (integrations.length) reasons.push(`Нужны интеграции — ${integrations.join(", ")}.`);
  return reasons;
}

function meetsTarget(actual: Target, target: Target) {
  return metrics[target.metric].higherIsBetter
    ? actual.percent >= target.percent
    : actual.percent <= target.percent;
}

export function rankContractors(
  project: ProjectProfile,
  strategy: Implementation,
  budget: number,
  netMonthly: number,
  contractors: readonly Contractor[],
  prioritizeVerified = false,
  limit = 3,
  personalize = false,
): ContractorRanking {
  if (!taskMetrics[project.task]?.includes(project.target.metric)) {
    throw new Error("Показатель не соответствует задаче.");
  }
  if (!Number.isFinite(project.target.percent) || project.target.percent < 0 || project.target.percent > 100) {
    throw new Error("Целевой KPI должен быть в пределах от 0 до 100%.");
  }
  if (!Number.isFinite(budget) || budget < 0) throw new Error("Некорректный бюджет.");

  if (!Number.isFinite(netMonthly * 12)) throw new Error("Некорректный месячный эффект.");

  const { complexity, suggestedFormat } = assessComplexity(project);
  const matches: ContractorRanking["matches"] = [];
  const excluded: ContractorRanking["excluded"] = [];

  for (const contractor of contractors) {
    const blockers = checkRequirements(project, strategy, budget, contractor);
    const industryCases = contractor.cases.filter(item => item.industry === project.industry && (item.experienceVerified ?? item.verified));
    if (project.requireIndustryExperience && !industryCases.length) {
      blockers.push("Нет подтверждённых проектов в отрасли заказчика.");
    }

    const relevant = contractor.cases.filter(item =>
      item.task === project.task && item.result?.metric === project.target.metric &&
      (!project.requireIndustryExperience || item.industry === project.industry),
    );
    const verified = relevant.filter(item => item.verified);
    const achieved = verified.filter(item => item.result && meetsTarget(item.result, project.target));
    const verifiedExperience = contractor.cases.some(item =>
      item.task === project.task && (item.experienceVerified ?? item.verified) &&
      (!project.requireIndustryExperience || item.industry === project.industry),
    );
    if (project.requireProvenTarget && !achieved.length) {
      blockers.push("Нет сопоставимого кейса с подтверждённым достижением целевого KPI.");
    }
    const netYear = contractor.setupPrice === null ? null : netMonthly * 12 - contractor.setupPrice;
    if (!personalize && netYear !== null && netYear <= 0) {
      blockers.push("При цене исполнителя чистый эффект первого года не положителен.");
    }
    if (blockers.length || contractor.setupPrice === null || netYear === null) {
      excluded.push({ id: contractor.id, reasons: blockers });
      continue;
    }

    // Задача, обязательные навыки и бюджет уже проверены. За них положено 40 баллов.
    // До трёх сопоставимых кейсов вес KPI снижен из-за малого числа наблюдений.
    const industryPoints = industryCases.length ? 20 : 0;
    const kpiPoints = 15 * achieved.length / Math.max(3, verified.length);
    const teamPoints = contractor.format === suggestedFormat || project.allowedFormats.length ? 10 : 5;
    const history = Math.max(1, contractor.completed);
    const deliveryPoints = 5 * contractor.onTime / history;
    const reliabilityPoints = 5 * contractor.successful / history;
    const supportPoints = contractor.support ? 5 : 0;
    const score = 40 + industryPoints + kpiPoints + teamPoints + deliveryPoints + reliabilityPoints + supportPoints;

    const reasons = [
      `${formats[contractor.format]}. Свободных специалистов — ${contractor.availablePeople}.`,
      `Подтверждённых проектов в отрасли — ${industryCases.length}.`,
      `Цель «${metrics[project.target.metric].label}» достигнута в ${achieved.length} из ${verified.length} проверенных сопоставимых проектов.`,
      `Из ${contractor.completed} проектов завершено в срок ${contractor.onTime}, успешно — ${contractor.successful}.`,
    ];
    if (!verified.length) reasons[2] = "Результаты по целевому KPI нужно подтвердить на пилоте.";
    if (prioritizeVerified && verifiedExperience) reasons.push("Есть подтверждённый опыт по этой задаче.");
    matches.push({
      id: contractor.id,
      name: contractor.name,
      format: contractor.format,
      setupPrice: contractor.setupPrice,
      deliveryDays: contractor.deliveryDays,
      score,
      netYear,
      verifiedCases: verified.length,
      relevantCases: relevant.length,
      ...(prioritizeVerified && { verification: verifiedExperience ? "verified_relevant" : "self_reported" }),
      reasons,
    });
  }

  matches.sort((a, b) =>
    Number(b.verification === "verified_relevant") - Number(a.verification === "verified_relevant") ||
    b.score - a.score || b.verifiedCases - a.verifiedCases ||
    a.setupPrice - b.setupPrice || a.id.localeCompare(b.id, "en"));
  return { complexity, suggestedFormat, matches: matches.slice(0, limit), excluded };
}

/** Demo adapter for the existing passport endpoint. */
export function matchContractors(
  project: ProjectProfile,
  strategy: Implementation,
  budget: number,
  netMonthly: number,
  contractors: readonly Contractor[],
): MatchingResult {
  return { ...rankContractors(project, strategy, budget, netMonthly, contractors), demo: true };
}
