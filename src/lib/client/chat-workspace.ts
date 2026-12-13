import { z } from 'zod';
import { describesTables } from '@/shared/work-topic';
import { industries, tasks } from '@/shared/matching';
import { persistSession, restoreSession, sessionSchema, type WizardSession } from './diagnostic';

const demoProfileKey = 'ai-vector:demo-profile';
const handoffKey = 'ai-vector:chat-handoff';
const accountDraftKey = 'ai-vector:chat-draft-owner';
const historyLimit = 20;
const businessSchema = z.object({
  company: z.string().trim().max(120),
  industry: z.enum(Object.keys(industries) as (keyof typeof industries)[]),
  task: z.enum([...Object.keys(tasks), 'other'] as (keyof typeof tasks | 'other')[]),
  activity: z.string().trim().max(200),
});
const workspaceSchema = z.object({
  active: z.string().nullable(),
  business: businessSchema.nullable(),
  threads: z.array(z.object({ id: z.string(), session: sessionSchema })).max(historyLimit),
});

export type ChatBusiness = z.infer<typeof businessSchema>;
export type ChatThread = z.infer<typeof workspaceSchema>['threads'][number];
export type ChatWorkspace = z.infer<typeof workspaceSchema>;
export const emptyWorkspace: ChatWorkspace = { active: null, business: null, threads: [] };

export function parseBusiness(data: FormData) {
  return businessSchema.safeParse(Object.fromEntries(data));
}

export function businessDescription(business: ChatBusiness) {
  return [
    'Отрасль: ' + industries[business.industry],
    business.activity && 'Деятельность: ' + business.activity,
    business.task !== 'other' && 'Направление диагностики: ' + tasks[business.task],
  ].filter(Boolean).join('. ') + '.';
}

export function demoName() {
  try { return sessionStorage.getItem(demoProfileKey)?.trim().slice(0, 60) || ''; }
  catch { return ''; }
}

export function setDemoName(name: string) {
  try {
    if (name) sessionStorage.setItem(demoProfileKey, name);
    else sessionStorage.removeItem(demoProfileKey);
  } catch { /* The in-memory profile remains available. */ }
}

const workspaceKey = (accountId: string) => 'ai-vector:account-chat-workspace:' + accountId;

export function readChatWorkspace(accountId: string): ChatWorkspace {
  try {
    const data = workspaceSchema.safeParse(JSON.parse(localStorage.getItem(workspaceKey(accountId)) ?? 'null'));
    if (data.success) return data.data;
  } catch { /* If storage is unavailable, the current chat still works. */ }
  return emptyWorkspace;
}

export function keepChatWorkspace(accountId: string, value: ChatWorkspace) {
  try { localStorage.setItem(workspaceKey(accountId), JSON.stringify(value)); }
  catch { /* Storage is optional. */ }
}

export function saveChatThread(workspace: ChatWorkspace, id: string, session: WizardSession): ChatWorkspace {
  return {
    ...workspace, active: id,
    threads: [{ id, session }, ...workspace.threads.filter(thread => thread.id !== id)].slice(0, historyLimit),
  };
}

export function threadTitle({ session }: ChatThread) {
  const first = session.messages.find(item => item.role === 'user')?.content;
  const title = session.draft.process || first;
  if (!title) return session.companyName || 'Новая диагностика';
  if (describesTables(title) && /пилим|делаем|табличк/i.test(title)) {
    return /excel|эксел|эксэл|xlsx/i.test(title + ' ' + first) ? 'Подготовка таблиц Excel' : 'Подготовка таблиц';
  }
  const short = title.trim().replace(/^(?:(?:короче|в общем|у нас|мы|вручную)[,\s]+)+/i, '').replace(/\s+/g, ' ');
  return short ? short[0].toUpperCase() + short.slice(1) : title;
}

export function persistAccountChat(accountId: string, session: WizardSession) {
  try {
    sessionStorage.setItem(accountDraftKey, accountId);
    persistSession(session);
  } catch { /* History stays available in the active chat. */ }
}

export function restoreAccountChat(accountId: string) {
  try {
    return sessionStorage.getItem(accountDraftKey) === accountId ? restoreSession() : null;
  } catch { return null; }
}

export function markCompanyChat(accountId: string) {
  try { sessionStorage.setItem(handoffKey, accountId); } catch { /* The diagnostic can still start from the chat. */ }
}

export function takeCompanyChat(accountId: string) {
  try {
    const marked = sessionStorage.getItem(handoffKey);
    sessionStorage.removeItem(handoffKey);
    return marked === accountId;
  } catch { return false; }
}
