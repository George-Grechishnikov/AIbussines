import "server-only";
import { randomUUID } from "node:crypto";
import { contractorEconomics } from "@/core/contractor-economics";
import { rankContractors } from "@/core/matching";
import { runAnalysis } from "@/server/analysis";
import { ApiFailure } from "@/server/http";
import { createPassport } from "@/server/passport";
import type { ChatMarketplaceResponse, CreateMarketplacePassport, MarketplaceMatchesResponse, MarketplacePassportResponse } from "@/shared/marketplace";
import type { AnalysisInput } from "@/shared/contracts";
import { industries, type ContractorCase, type ProjectProfile } from "@/shared/matching";
import { database } from "./db";
import { marketplaceCandidates } from "./profiles";

export async function publishPassport(owner: string, data: CreateMarketplacePassport): Promise<MarketplacePassportResponse> {
  const result = runAnalysis(data.input);
  const strategy = result.recommendation;
  const variant = result.variants.find(item => item.strategy === strategy);
  if (!variant || (strategy !== "automation" && strategy !== "ai")) {
    throw new ApiFailure(422, "PILOT_NOT_RECOMMENDED", result.reasons[0] ?? "Текущая рекомендация не предполагает пилот.");
  }
  const passport = createPassport(data.input, data.project, { result, catalog: "marketplace" }).passport!;
  const passportId = randomUUID();
  await database().query(
    `INSERT INTO marketplace_passports (id, user_id, analysis_input, project_profile, strategy, net_monthly, rules_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [passportId, owner, data.input, data.project, strategy, variant.base.netMonthly, result.rulesVersion],
  );
  return { passportId, passport, recommendation: strategy, rulesVersion: result.rulesVersion };
}

type SavedPassport = {
  analysis_input: AnalysisInput;
  project_profile: ProjectProfile;
  strategy: "automation" | "ai";
  net_monthly: number;
  rules_version: string;
};

// В объяснении показываем только отрасли, без ссылок и описаний из портфолио.
function caseReasons(project: ProjectProfile, cases: ContractorCase[]) {
  const reasons: string[] = [];
  for (const verified of [true, false]) {
    const sectors = new Set(cases.filter(item => item.experienceVerified === verified).map(item => item.industry));
    if (!sectors.size) continue;
    const context: string[] = [];
    if (sectors.delete(project.industry)) context.push(`Ваша отрасль — ${industries[project.industry]}`);
    if (sectors.size) context.push(`Та же задача в других отраслях — ${[...sectors].map(key => industries[key]).join(", ")}`);
    const label = verified ? "Подтверждённый опыт" : "Заявлено исполнителем без проверки и приоритета";
    reasons.push(`${label}. ${context.join(". ")}.`);
  }
  return reasons;
}

async function candidatesFor(project: ProjectProfile) {
  const catalog = await marketplaceCandidates();
  return catalog.map(candidate => {
    const relevant = candidate.cases.filter(item => item.task === project.task &&
      (!project.requireIndustryExperience || item.industry === project.industry));
    return {
      ...candidate,
      // Неподтверждённые кейсы не участвуют в баллах, проверке требований и прогнозе.
      cases: relevant.filter(item => item.experienceVerified),
      caseReasons: caseReasons(project, relevant),
    };
  });
}

function personalizedRanking(
  input: AnalysisInput, project: ProjectProfile, strategy: SavedPassport["strategy"],
  netMonthly: number, catalog: Awaited<ReturnType<typeof candidatesFor>>, limit: number,
) {
  const ranking = rankContractors(project, strategy, input.budget, netMonthly, catalog, true, catalog.length, true);
  const candidates = new Map(catalog.map(item => [item.id, item]));
  const matches = ranking.matches.map(match => {
    const contractor = candidates.get(match.id)!;
    const forecast = contractorEconomics(input, project, strategy, contractor);
    const reasons = [...match.reasons, ...contractor.caseReasons];
    if (forecast.netYear <= 0) reasons.push("По этому предложению нет прибыли за первый год с учётом срока внедрения.");
    return { ...match, ...forecast, reasons, verification: match.verification ?? "self_reported" };
  });
  // Сохраняем исходный порядок подбора внутри каждой группы.
  matches.sort((a, b) => Number(b.netYear > 0) - Number(a.netYear > 0));
  return { ...ranking, matches: matches.slice(0, limit), candidates };
}

export async function findMatches(owner: string, passportId: string): Promise<MarketplaceMatchesResponse> {
  const { rows } = await database().query<SavedPassport>(
    `SELECT analysis_input, project_profile, strategy, net_monthly, rules_version
     FROM marketplace_passports WHERE id = $1 AND user_id = $2`, [passportId, owner],
  );
  const snapshot = rows[0];
  if (!snapshot) throw new ApiFailure(404, "PASSPORT_NOT_FOUND", "Паспорт не найден.");
  const catalog = await candidatesFor(snapshot.project_profile);
  const ranking = personalizedRanking(snapshot.analysis_input, snapshot.project_profile, snapshot.strategy,
    snapshot.net_monthly, catalog, 3);
  return {
    passportId, catalog: "marketplace", recommendation: snapshot.strategy, rulesVersion: snapshot.rules_version,
    suggestedFormat: ranking.suggestedFormat, complexity: ranking.complexity,
    matches: ranking.matches,
    reasons: ranking.matches.length ? [] : catalog.length ? ["Нет исполнителей, подходящих под требования паспорта."] :
      ["В каталоге пока нет опубликованных профилей."],
  };
}

export async function matchChatProject(data: CreateMarketplacePassport): Promise<ChatMarketplaceResponse> {
  const result = runAnalysis(data.input);
  const strategy = result.recommendation;
  if (strategy !== "automation" && strategy !== "ai") {
    throw new ApiFailure(422, "PILOT_NOT_RECOMMENDED", result.reasons[0] ?? "Текущая рекомендация не предполагает пилот.");
  }
  const variant = result.variants.find(item => item.strategy === strategy)!;
  const catalog = await candidatesFor(data.project);
  const ranking = personalizedRanking(data.input, data.project, strategy, variant.base.netMonthly, catalog, 10);
  return {
    catalog: "marketplace", recommendation: strategy, rulesVersion: result.rulesVersion,
    suggestedFormat: ranking.suggestedFormat, complexity: ranking.complexity,
    matches: ranking.matches.map(match => {
      const candidate = ranking.candidates.get(match.id)!;
      return {
        ...match,
        summary: candidate.summary, skills: candidate.skills, integrations: candidate.integrations,
        verifiedIndustries: Array.from(new Set(candidate.cases.map(item => item.industry))),
      };
    }),
    reasons: ranking.matches.length ? [] : catalog.length ? ["Нет исполнителей, подходящих под требования проекта."] :
      ["В маркетплейсе пока нет опубликованных профилей."],
  };
}
