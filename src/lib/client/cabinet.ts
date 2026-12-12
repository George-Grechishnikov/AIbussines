import type { Company, SavedReport, WorkspaceResponse } from '@/shared/workspace';
import { industries } from '@/shared/matching';
import { markCompanyChat, persistAccountChat } from './chat-workspace';
import { EMPTY_DRAFT } from '@/shared/contracts';
import { assumptionsFromInput, defaultAssumptions, draftFromInput, recommendationTitles, type WizardSession } from './diagnostic';

export type Profile = { id: string; name: string; email: string };
async function request<T>(path: string, command?: object): Promise<T> {
  const response = await fetch(path, {
    method: command ? 'POST' : 'GET', cache: 'no-store',
    headers: command ? { 'Content-Type': 'application/json' } : {},
    body: command ? JSON.stringify(command) : undefined, signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Не удалось выполнить запрос.');
  return result;
}

export const account = (command?: object) => request<{user: Profile | null}>('/api/account', command);
export const workspace = (command?: object) => request<WorkspaceResponse>('/api/workspace', command);

export function openChat(accountId: string, company: Company, report?: SavedReport) {
  const industry = (Object.keys(industries) as (keyof typeof industries)[]).find(key => industries[key] === company.industry);
  const session: WizardSession = {
    companyId: company.id, companyName: company.name, processId: report?.processId,
    draft: report ? draftFromInput(report.input) : EMPTY_DRAFT,
    assumptions: report ? assumptionsFromInput(report.input) : defaultAssumptions,
    report: report ?? null, simulation: null, demo: false, missing: [], mode: null,
    projectDraft: report?.project ?? (industry ? {industry} : {}), projectEnabled: !!report?.project,
    skipped: report ? Object.entries(report.input.readiness).filter(([, value]) => value === null).map(([key]) => key) : [],
    messages: report ? [
      { role: 'user', content: report.input.process },
      { role: 'assistant', content: recommendationTitles[report.result.recommendation] + '\n' + report.result.reasons.join('\n') },
    ] : [],
  };
  persistAccountChat(accountId, session);
  markCompanyChat(accountId);
  window.location.assign(new URL('/chat', window.location.origin));
}
