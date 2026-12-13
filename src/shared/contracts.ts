import type { MatchingResult, ProjectProfile } from "./matching";

// Скопировать в src/shared/contracts.ts. Не менять без согласования троих.
export type Strategy = 'baseline' | 'automation' | 'ai';
export type Readiness = {
  baselineMeasured: boolean | null; dataAvailable: boolean | null;
  integrationPossible: boolean | null; processOwner: boolean | null;
  dataAccessAllowed: boolean | null;
};
export type Draft = {
  process: string | null; monthlyVolume: number | null; minutesPerItem: number | null;
  hourlyCost: number | null; budget: number | null; readiness: Readiness;
};
export type Assumption = { setupCost: number; monthlyCost: number; timeReduction: number; qualityMeetsTarget: boolean };
export type AnalysisInput = {
  sources?: import('./fact-sources').Sources;
  effects?: import("./effects").Effect[];
  process: string; monthlyVolume: number; minutesPerItem: number; hourlyCost: number;
  budget: number; readiness: Readiness; realizationFactor: number;
  automation: Assumption; ai: Assumption;
};
export type Scenario = { reduction: number; grossMonthly: number; netMonthly: number; netYear: number; roi: number | null; paybackMonths: number | null };
export type Variant = { firstProfitableVolume?: number | null; strategy: Strategy; conservative: Scenario; base: Scenario; optimistic: Scenario; eligible: boolean; reasons: string[] };
export type AnalysisResult = {
  rulesVersion: string; currentMonthlyLabor: number; readinessScore: number;
  readinessKnownWeight: number; readinessMissing: string[]; blockers: string[];
  variants: Variant[]; recommendation: Strategy | 'prepare'; reasons: string[];
};
export type ChatMessage = { role: 'user' | 'assistant'; content: string };
export type ChatRequest = { projectDraft?: Partial<ProjectProfile>; messages: ChatMessage[]; draft: Draft };
export type ChatResponse = {
  projectDraft?: Partial<ProjectProfile>;
  projectMissing?: string[];
  project?: ProjectProfile;
  reply: string; draft: Draft; missing: string[]; mode: 'llm' | 'guided' };
export type AnalyzeRequest = { input: AnalysisInput };
export type AnalyzeResponse = { result: AnalysisResult };
export type Passport = { title: string; goal: string; requirements: string[]; kpis: { name: string; baseline: string; target: string; verification: string }[]; assumptions: string[]; exclusions: string[]; estimatedBudget: number };
export type Solution = { id: string; title: string; description: string; reason: string; demo: true };
export type PassportRequest = AnalyzeRequest & { project?: ProjectProfile };
export type PassportResponse = {
  passport: Passport | null;
  solutions: Solution[];
  nextSteps: string[];
  matching?: MatchingResult;
};
export type ApiError = { error: { code: string; message: string } };
export const EMPTY_DRAFT: Draft = { process: null, monthlyVolume: null, minutesPerItem: null, hourlyCost: null, budget: null, readiness: { baselineMeasured: null, dataAvailable: null, integrationPossible: null, processOwner: null, dataAccessAllowed: null } };
export const DEMO_INPUT: AnalysisInput = {
  process: 'Обработка входящих заявок', monthlyVolume: 1000, minutesPerItem: 10, hourlyCost: 600, budget: 150000,
  readiness: { baselineMeasured: true, dataAvailable: true, integrationPossible: true, processOwner: true, dataAccessAllowed: true },
  realizationFactor: 0.8,
  automation: { setupCost: 60000, monthlyCost: 8000, timeReduction: 0.5, qualityMeetsTarget: true },
  ai: { setupCost: 120000, monthlyCost: 15000, timeReduction: 0.6, qualityMeetsTarget: true },
};
