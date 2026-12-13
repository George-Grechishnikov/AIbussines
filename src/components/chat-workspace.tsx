'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, MessageSquare, Moon, Search, Sun, X } from 'lucide-react';
import Link from 'next/link';
import { account, type Profile } from '@/lib/client/cabinet';
import { describesTables } from '@/shared/work-topic';
import { EMPTY_DRAFT } from '@/shared/contracts';
import { defaultAssumptions, type WizardSession } from '@/lib/client/diagnostic';
import {
  businessDescription, emptyWorkspace, keepChatWorkspace, persistAccountChat, readChatWorkspace, restoreAccountChat,
  saveChatThread, takeCompanyChat, threadTitle, type ChatBusiness, type ChatWorkspace,
} from '@/lib/client/chat-workspace';
import { fromDescription, promptFor } from '@/lib/client/brief';
import { Brand } from './brand';
import { ChatOnboarding } from './chat-onboarding';
import { useWorkspaceTheme } from './use-workspace-theme';
import { VectorChat } from './vector-chat';

const initial: WizardSession = {
  draft: EMPTY_DRAFT, messages: [], assumptions: defaultAssumptions, missing: [], mode: null,
  report: null, simulation: null, demo: false, projectEnabled: false, projectDraft: {},
};

type ChatOptions = { provider: string; localSpeech: boolean; neuralVoice: boolean };

function restoreTopic(session: WizardSession) {
  const first = session.messages.find(item => item.role === 'user')?.content;
  if (!first || session.report || session.draft.monthlyVolume !== null
    || !/заяв|обращен/i.test(session.draft.process ?? '') || !describesTables(first)) return session;
  const corrected = fromDescription({ ...session, draft: { ...session.draft, process: null },
    context: session.context?.split('Направление диагностики:')[0], objective: undefined }, first);
  const next = { ...session, ...corrected, skipObjective: false };
  return { ...next, messages: [...session.messages.slice(-99), { role: 'assistant' as const, content: promptFor(next) }] };
}

function ChatHistory({ workspace, select }: { workspace: ChatWorkspace; select: (id: string) => void }) {
  const [query, setQuery] = useState<string | null>(null);
  const search = query?.trim().toLowerCase();
  const threads = search ? workspace.threads.filter(thread => [
    threadTitle(thread), thread.session.companyName, ...thread.session.messages.map(message => message.content),
  ].some(value => value?.toLowerCase().includes(search))) : workspace.threads;

  function closeSearch() {
    setQuery(null);
    requestAnimationFrame(() => document.getElementById('history-search')?.focus());
  }

  return <section className="chat-history" aria-labelledby="history-title">
    <div className="history-tools">
      <h2 id="history-title">История чатов</h2>
      <button id="history-search" type="button" aria-label={query === null ? 'Поиск по чатам' : 'Закрыть поиск'}
        aria-expanded={query !== null} onClick={() => query === null ? setQuery('') : closeSearch()}>
        {query === null ? <Search size={16} /> : <X size={16} />}
      </button>
    </div>
    {query !== null && <input autoFocus aria-label="Поиск по чатам" placeholder="Название или сообщение" value={query}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); closeSearch(); }
      }} onChange={event => setQuery(event.target.value)} />}
    {!threads.length && <p role="status">Ничего не найдено</p>}
    {threads.map(thread => {
      const title = threadTitle(thread);
      return <button key={thread.id} type="button" title={title} className="history-entry"
        aria-current={thread.id === workspace.active ? 'page' : undefined} onClick={() => select(thread.id)}>
        <MessageSquare size={16} aria-hidden="true" /><span>{title}</span>
      </button>;
    })}
  </section>;
}

export function ChatWorkspaceApp(options: ChatOptions) {
  const appearance = useWorkspaceTheme();
  const [loaded, setLoaded] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [workspace, setWorkspace] = useState(emptyWorkspace);
  const [intake, setIntake] = useState(false);
  const [pending, setPending] = useState<WizardSession | null>(null);
  const active = workspace.threads.find(item => item.id === workspace.active);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const { user } = await account();
        if (cancelled) return;
        setProfile(user);
        if (!user) return;
        const stored = { ...readChatWorkspace(user.id) };
        stored.threads = stored.threads.map(thread => ({ ...thread, session: restoreTopic(thread.session) }));
        const saved = takeCompanyChat(user.id) ? restoreAccountChat(user.id) : null;
        if (saved && !saved.demo) {
          if (saved.report || saved.context) {
            const previous = stored.threads.find(item => item.id === saved.chatId ||
              (saved.processId && item.session.processId === saved.processId && item.session.companyId === saved.companyId));
            const id = previous?.id ?? crypto.randomUUID();
            const restored = { ...previous?.session, ...saved, context: saved.context ?? previous?.session.context, chatId: id };
            persistAccountChat(user.id, restored);
            setWorkspace(saveChatThread(stored, id, restored));
          } else {
            setWorkspace(stored);
            setPending(saved);
            setIntake(true);
          }
        } else {
          setWorkspace(stored);
          const current = stored.threads.find(item => item.id === stored.active);
          if (current) persistAccountChat(user.id, { ...current.session, chatId: current.id });
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    }

    void boot();
    return () => { cancelled = true; };
  }, [attempt]);

  useEffect(() => {
    if (loaded && profile && !loadError) keepChatWorkspace(profile.id, workspace);
  }, [loaded, profile, loadError, workspace]);

  function begin(business: ChatBusiness) {
    if (!profile) return;
    const seed = pending ?? initial;
    const id = crypto.randomUUID();
    const session: WizardSession = {
      ...seed, chatId: id,
      companyName: seed.companyName || business.company || undefined,
      context: [businessDescription(business), seed.context].filter(Boolean).join(' ').slice(0, 4000),
      projectDraft: {
        ...seed.projectDraft, industry: seed.projectDraft.industry ?? business.industry,
        ...(business.task !== 'other' && !seed.projectDraft.task ? { task: business.task } : {}),
      },
    };
    if (!session.messages.length && !session.draft.process) {
      session.messages = [{ role: 'assistant', content: promptFor(session) }];
    }
    persistAccountChat(profile.id, session);
    setWorkspace(current => saveChatThread({ ...current, business }, id, session));
    setPending(null);
    setIntake(false);
  }

  function save(session: WizardSession) {
    if (!profile || !active) return;
    const updated = { ...session, chatId: active.id };
    persistAccountChat(profile.id, updated);
    setWorkspace(current => saveChatThread(current, active.id, updated));
  }

  function select(id: string) {
    const selected = workspace.threads.find(thread => thread.id === id);
    if (!profile || !selected || id === workspace.active) return;
    persistAccountChat(profile.id, { ...selected.session, chatId: id });
    setWorkspace(current => ({ ...current, active: id }));
  }

  function newChat() {
    setPending(null);
    setIntake(true);
  }

  if (!loaded || !profile || !active || intake) return <main className="vector chat-start" data-theme={appearance.theme} id="main">
    <header><Brand /><nav><Link href="/entrepreneur">Кабинет</Link>
      <button className="theme-toggle" aria-label={appearance.theme === 'light' ? 'Тёмная тема' : 'Светлая тема'} onClick={appearance.switchTheme}>
        {appearance.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
      </button>
    </nav></header>
    {!loaded ? <p className="chat-loading" role="status">Открываем чат…</p> :
      loadError ? <section className="chat-setup">
        <h1>Не удалось открыть кабинет</h1>
        <p>Проверьте соединение и попробуйте ещё раз.</p>
        <button type="button" className="button button-outline" onClick={() => {
          setLoadError(false);
          setLoaded(false);
          setAttempt(previous => previous + 1);
        }}>Повторить попытку</button>
      </section> : !profile ? <section className="chat-setup" aria-labelledby="setup-title">
        <div className="setup-art" aria-hidden="true" />
        <h1 id="setup-title">Создайте кабинет предпринимателя</h1>
        <p>Обсудите задачу с Росой, сравните варианты автоматизации и сохраните расчёт в кабинете.</p>
        <div className="setup-actions">
          <Link className="button button-primary" href="/entrepreneur?from=chat&register=1">Создать кабинет <ArrowRight size={17} aria-hidden="true" /></Link>
          <Link className="button button-outline" href="/entrepreneur?from=chat">Войти в кабинет</Link>
        </div>
      </section> : <ChatOnboarding initial={workspace.business} company={pending?.companyName}
        onBusiness={begin} back={active ? () => { persistAccountChat(profile.id, active.session); setIntake(false); setPending(null); } : undefined} />}
  </main>;

  return <VectorChat {...options} {...appearance} accountName={profile.name} key={active.id} initialSession={active.session} saveSession={save}
    onNewChat={newChat} activeChatId={active.id} chatTitle={threadTitle(active)}
    passports={workspace.threads.flatMap(thread => (thread.session.passports ?? []).map(item => ({ ...item, chatId: thread.id })))
      .sort((a, b) => b.createdAt - a.createdAt)}
    historyPanel={onSelect => <ChatHistory workspace={workspace} select={id => { onSelect(); select(id); }} />} />;
}
