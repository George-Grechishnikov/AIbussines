'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { account, type Profile } from '@/lib/client/cabinet';
import { EMPTY_DRAFT } from '@/shared/contracts';
import { defaultAssumptions, type WizardSession } from '@/lib/client/diagnostic';
import {
  businessDescription, emptyWorkspace, keepChatWorkspace, persistAccountChat, readChatWorkspace, restoreAccountChat,
  saveChatThread, takeCompanyChat, threadTitle, type ChatBusiness,
} from '@/lib/client/chat-workspace';
import { promptFor } from '@/lib/client/brief';
import { Brand } from './brand';
import { ChatOnboarding } from './chat-onboarding';
import { VectorChat } from './vector-chat';

const initial: WizardSession = {
  draft: EMPTY_DRAFT, messages: [], assumptions: defaultAssumptions, missing: [], mode: null,
  report: null, simulation: null, demo: false, projectEnabled: false, projectDraft: {},
};

type ChatOptions = { provider: string; localSpeech: boolean; neuralVoice: boolean };

export function ChatWorkspaceApp(options: ChatOptions) {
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
        const stored = readChatWorkspace(user.id);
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

  if (!loaded || !profile || !active || intake) return <main className="vector" id="main">
    <header><Brand /><nav><Link href="/entrepreneur">Кабинет</Link></nav></header>
    {!loaded ? <p className="conversation" role="status">Открываем чат…</p> :
      loadError ? <section className="conversation chat-setup">
        <h1>Не удалось открыть кабинет</h1>
        <p>Проверьте соединение и попробуйте ещё раз.</p>
        <button type="button" className="button button-outline" onClick={() => {
          setLoadError(false);
          setLoaded(false);
          setAttempt(previous => previous + 1);
        }}>Повторить попытку</button>
      </section> : !profile ? <section className="conversation chat-setup" aria-labelledby="setup-title">
        <h1 id="setup-title">Создайте кабинет предпринимателя</h1>
        <p>После входа расскажите о бизнесе. Роса поможет собрать показатели и сохранить результаты диагностики в кабинете.</p>
        <div className="setup-actions">
          <Link className="button button-primary" href="/entrepreneur?from=chat&register=1">Создать кабинет <ArrowRight size={17} aria-hidden="true" /></Link>
          <Link className="button button-outline" href="/entrepreneur?from=chat">Войти в кабинет</Link>
        </div>
      </section> : <ChatOnboarding initial={workspace.business} company={pending?.companyName}
        onBusiness={begin} back={active ? () => { persistAccountChat(profile.id, active.session); setIntake(false); setPending(null); } : undefined} />}
  </main>;

  return <VectorChat {...options} key={active.id} initialSession={active.session} saveSession={save}
    onNewChat={newChat} activeChatId={active.id} chatTitle={threadTitle(active)}
    passports={workspace.threads.flatMap(thread => (thread.session.passports ?? []).map(item => ({ ...item, chatId: thread.id })))
      .sort((a, b) => b.createdAt - a.createdAt)}
    historyPanel={<section className="chat-history" aria-labelledby="history-title">
      <h2 id="history-title">История чатов</h2>
      {workspace.threads.map(thread => <button key={thread.id} type="button"
        aria-current={thread.id === active.id ? 'page' : undefined} onClick={() => select(thread.id)}>
        <MessageSquare size={16} aria-hidden="true" /> <span>{threadTitle(thread)}</span>
      </button>)}
      <small>{profile.name} · История в этом браузере</small>
    </section>} />;
}
