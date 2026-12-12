import "server-only";
import { randomUUID } from "node:crypto";
import { rankContractors } from "@/core/matching";
import { runAnalysis } from "@/server/analysis";
import { ApiFailure } from "@/server/http";
import { createPassport } from "@/server/passport";
import type { CreateMarketplacePassport, MarketplaceMatchesResponse, MarketplacePassportResponse } from "@/shared/marketplace";
import type { AnalysisInput } from "@/shared/contracts";
import type { ProjectProfile } from "@/shared/matching";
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

export async function findMatches(owner: string, passportId: string): Promise<MarketplaceMatchesResponse> {
  const { rows } = await database().query<SavedPassport>(
    `SELECT analysis_input, project_profile, strategy, net_monthly, rules_version
     FROM marketplace_passports WHERE id = $1 AND user_id = $2`, [passportId, owner],
  );
  const snapshot = rows[0];
  if (!snapshot) throw new ApiFailure(404, "PASSPORT_NOT_FOUND", "Паспорт не найден.");
  const catalog = await marketplaceCandidates();
  const ranking = rankContractors(snapshot.project_profile, snapshot.strategy, snapshot.analysis_input.budget,
    snapshot.net_monthly, catalog, true);
  return {
    passportId, catalog: "marketplace", recommendation: snapshot.strategy, rulesVersion: snapshot.rules_version,
    suggestedFormat: ranking.suggestedFormat, complexity: ranking.complexity,
    matches: ranking.matches.map(match => ({ ...match, verification: match.verification ?? "self_reported" })),
    reasons: ranking.matches.length ? [] : catalog.length ? ["Нет исполнителей, подходящих под требования паспорта."] :
      ["В каталоге пока нет опубликованных профилей."],
  };
}
