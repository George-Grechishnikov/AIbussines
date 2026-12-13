import type { AnalysisInput, Passport } from "./contracts";
import type { Format, Industry, MatchingResult, ProjectProfile, Target, Task } from "./matching";

export const demoModerationDelayMs = 2000;
export type DemoModerationMode = "tagged" | "local";

export type MarketplaceSession = {
  user: { id: string; githubLogin: string | null; hasPassword: boolean; moderator: boolean } | null;
};

export type DeveloperProfile = {
  name: string;
  summary: string;
  format: Format;
  strategies: ("ai" | "automation")[];
  tasks: Task[];
  skills: string[];
  integrations: string[];
  availablePeople: number;
  setupPrice: number;
  deliveryDays: number;
  support: boolean;
};

export type DeveloperCase = {
  title: string;
  contribution: string;
  industry: Industry;
  task: Task;
  evidenceUrls: string[];
  result: Target | null;
};

type Revision = { revision: number; reviewNote: string | null };
export type ProfileRecord = Revision & {
  id: string;
  status: "draft" | "pending" | "published" | "paused" | "rejected";
  details: DeveloperProfile;
};
export type CaseRecord = Revision & {
  id: string;
  status: "draft" | "pending" | "approved" | "rejected";
  details: DeveloperCase;
  experienceVerified: boolean;
  kpiVerified: boolean;
};
export type ReviewRequest =
  | { kind: "profile"; id: string; revision: number; approve: boolean; note?: string }
  | { kind: "case"; id: string; revision: number; approve: boolean; note?: string; experienceVerified: boolean; kpiVerified: boolean };

export type CreateMarketplacePassport = {
  input: AnalysisInput;
  project: ProjectProfile;
};
export type MarketplacePassportResponse = {
  passportId: string;
  passport: Passport;
  recommendation: "automation" | "ai";
  rulesVersion: string;
};
export type MarketplaceMatchesResponse = {
  passportId: string;
  catalog: "marketplace";
  recommendation: MarketplacePassportResponse["recommendation"];
  rulesVersion: string;
  suggestedFormat: Format;
  complexity: number;
  matches: (MatchingResult["matches"][number] & {
    verification: "verified_relevant" | "self_reported";
  })[];
  reasons: string[];
};

export type ChatMarketplaceResponse = Omit<MarketplaceMatchesResponse, "passportId" | "matches"> & {
  matches: (MarketplaceMatchesResponse["matches"][number] & {
    summary: string;
    skills: string[];
    integrations: string[];
    verifiedIndustries: Industry[];
  })[];
};
