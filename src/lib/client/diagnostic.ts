import { factKeys, sourcesSchema } from '@/shared/fact-sources';
import { lossDraftSchema } from './loss-interview';
import { z } from 'zod';
import { DEMO_INPUT, type AnalysisInput, type Draft, type Readiness } from '@/shared/contracts';
import { DIAGNOSTIC_FIELDS, getDiagnosticFieldLabel } from '@/shared/diagnostic-fields';
import { chatMarketplaceSchema, passportResponseSchema, assumptionsSchema, draftSchema, inputSchema, messageSchema, resultSchema, projectDraftSchema, projectProfileSchema } from './schemas';
import type { ProjectProfile } from '@/shared/matching';

// Keep input controls within the bounds accepted by the diagnostics API.
export const volumeLimit = 10_000_000;
export const moneyLimit = 1_000_000_000;
export const demoVolumes = [100, 1000, 2000] as const;

export const factFields = ([
  { key: 'monthlyVolume', placeholder: '1 000', max: volumeLimit, step: 1 },
  { key: 'minutesPerItem', placeholder: '10', max: 1440, step: 'any' },
  { key: 'hourlyCost', placeholder: '600', max: moneyLimit, step: 'any' },
  { key: 'budget', placeholder: '150 000', max: moneyLimit, step: 'any' },
] as const).map(field => ({ ...field, ...DIAGNOSTIC_FIELDS[field.key] }));

const readinessKeys: (keyof Readiness)[] = [
  'baselineMeasured', 'dataAvailable', 'integrationPossible', 'processOwner', 'dataAccessAllowed',
];
export const readinessFields = readinessKeys.map(key => ({ key, label: getDiagnosticFieldLabel(key) }));

export const draftFromInput = ({ process, monthlyVolume, minutesPerItem, hourlyCost, budget, readiness }: AnalysisInput): Draft =>
  ({ process, monthlyVolume, minutesPerItem, hourlyCost, budget, readiness });

export const assumptionsFromInput = ({ realizationFactor, automation, ai }: AnalysisInput) =>
  ({ realizationFactor, automation, ai });

export const defaultAssumptions = assumptionsFromInput(DEMO_INPUT);

// The first local answer names the process. Numeric facts always require
// dedicated controls when the provider cannot extract them.
export function guidedDraft(latest: Draft, sent: Draft, content: string): Draft {
  const name = content.trim();
  if (latest.process || sent.process || !name || name.length > 300) return latest;
  return { ...latest, process: name };
}

export function guidedQuestion(draft: Draft) {
  if (!draft.process?.trim()) return `${DIAGNOSTIC_FIELDS.process.question} Укажите его в карточке.`;
  const missingFact = factFields.find(({ key }) => draft[key] === null);
  if (missingFact) return `${missingFact.question} Внесите значение в карточку процесса.`;
  return 'Основные цифры заполнены. Уточните готовность, проверьте допущения и подтвердите карточку.';
}

export function mergeChatDraft(latest: Draft, sent: Draft, reply: Draft): Draft {
  const latestFacts = { ...latest };
  for (const { key } of factFields) {
    if (latest[key] === sent[key]) latestFacts[key] = reply[key] ?? latest[key];
  }
  if (latest.process === sent.process) latestFacts.process = reply.process ?? latest.process;
  const readiness = { ...latest.readiness };
  for (const { key } of readinessFields) {
    if (latest.readiness[key] === sent.readiness[key]) readiness[key] = reply.readiness[key] ?? latest.readiness[key];
  }
  return { ...latestFacts, readiness };
}

export const reportSchema = z.object({
  input: inputSchema,
  result: resultSchema,
  project: projectProfileSchema.optional(),
});

const savedReportSchema = reportSchema.extend({
  source: z.enum(['api', 'preview']).optional(),
}).nullable().transform(report => {
  if (!report || report.source === 'preview') return null;
  return { input: report.input, result: report.result, ...(report.project ? { project: report.project } : {}) };
});

const chatPassportSchema = z.object({
  key: z.string(), createdAt: z.number(), report: reportSchema, data: passportResponseSchema,
  companyName: z.string().optional(), context: z.string().optional(), objective: z.string().optional(),
});

export const indirectSchema = z.object({
  key: z.enum(factKeys), first: z.number().nonnegative().optional(),
});

export const sessionSchema = z.object({
  chatId: z.uuid().optional(),
  effects: inputSchema.shape.effects,
  sources: sourcesSchema.optional(),
  formulas: z.partialRecord(z.enum(factKeys), z.string().max(200)).optional(),
  indirect: indirectSchema.optional(),
  lossDraft: lossDraftSchema.optional(),
  introduction: z.enum(['meet', 'skip']).optional(),
  context: z.string().optional(),
  objective: z.string().optional(),
  skipObjective: z.boolean().optional(),
  companyId: z.string().optional(),
  companyName: z.string().optional(),
  processId: z.string().optional(),
  draft: draftSchema,
  assumptions: assumptionsSchema,
  messages: z.array(messageSchema).max(100),
  missing: z.array(z.string()).default([]),
  mode: z.enum(['guided', 'llm', 'offline']).nullable(),
  demo: z.boolean(),
  skipped: z.array(z.string()).optional(),
  discovery: z.boolean().optional(),
  goalChoices: z.array(z.string().max(100)).max(3).optional(),
  collectingProject: z.boolean().optional(),
  marketplace: z.object({ key: z.string(), data: chatMarketplaceSchema }).optional(),
  favoriteCandidates: z.array(z.uuid()).max(100).optional(),
  selectedCandidate: z.object({ key: z.string(), id: z.uuid() }).optional(),
  passports: z.array(chatPassportSchema).max(20).optional(),
  report: savedReportSchema,
  simulation: savedReportSchema.default(null),
  projectEnabled: z.boolean().default(false), projectDraft: projectDraftSchema.default({}),
});

export type WizardSession = z.infer<typeof sessionSchema>;
export type Report = z.infer<typeof reportSchema>;
export type ChatPassport = z.infer<typeof chatPassportSchema>;

export function reportKey(report: Report) {
  return JSON.stringify([inputSchema.parse(report.input), report.project ? projectProfileSchema.parse(report.project) : null, report.result.rulesVersion]);
}

export function appendChatPassport(session: WizardSession, report: Report, data: ChatPassport['data']): WizardSession {
  const { companyName, context, objective } = session;
  const entry = { key: reportKey(report), report, data, createdAt: Date.now(), companyName, context, objective };
  return { ...session, passports: [entry, ...(session.passports ?? [])].slice(0, 20) };
}

export function projectCanRun(report: Report | null) {
  return report?.result.recommendation === 'ai' || report?.result.recommendation === 'automation';
}

// Preserve manual edits made while the chat request was in flight, including explicit unknowns.
export function mergeProjectDraft(latest: Partial<ProjectProfile>, sent: Partial<ProjectProfile>, reply: Partial<ProjectProfile>) {
  const updated = { ...latest };
  for (const key of Object.keys(reply) as (keyof ProjectProfile)[]) {
    if (key === 'target' && latest.task !== sent.task) continue;
    if (JSON.stringify(latest[key]) === JSON.stringify(sent[key])) Object.assign(updated, { [key]: reply[key] });
  }
  return updated;
}

const sessionKey = 'ai-vector:diagnostic:v1';
const intentKey = 'ai-vector:start';
export function takeDescription() {
  try {
    const description = sessionStorage.getItem(intentKey) ?? '';
    sessionStorage.removeItem(intentKey);
    return description.slice(0, 300);
  } catch {
    return '';
  }
}

export function clearSession() {
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(intentKey);
}

export function restoreSession() {
  try {
    const saved = sessionSchema.safeParse(JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null'));
    return saved.success ? saved.data : null;
  } catch {
    return null;
  }
}

export function persistSession(session: WizardSession) {
  try { sessionStorage.setItem(sessionKey, JSON.stringify(session)); } catch { /* Keep the active in-memory session. */ }
}

export const integer = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
export const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });

export const strategyTitles = {
  baseline: 'Текущий процесс',
  automation: 'Автоматизация',
  ai: 'Искусственный интеллект',
  prepare: 'Подготовка бизнеса',
};

export const recommendationTitles = {
  baseline: 'Сохранить текущий процесс',
  automation: 'Внедрить обычную автоматизацию',
  ai: 'Внедрить искусственный интеллект',
  prepare: 'Сначала подготовить бизнес',
};
