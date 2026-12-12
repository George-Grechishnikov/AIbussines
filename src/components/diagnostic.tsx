'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BarChart3, ClipboardList, FileText, Play, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { ApiClientError } from '@/shared/api-client';
import { DEMO_INPUT, EMPTY_DRAFT, type AnalysisInput, type ChatMessage, type PassportResponse } from '@/shared/contracts';
import { errorMessage, requestAnalysis, requestChat, requestPassport } from '@/lib/client/api';
import {
  defaultAssumptions, demoVolumes, draftFromInput, guidedQuestion, mergeChatDraft, persistSession,
  restoreSession, takeDescription, type Report, type WizardSession,
} from '@/lib/client/diagnostic';
import { AnalysisReport } from './analysis-report';
import { Brand } from './brand';
import { ChatPanel, InlineNotice, ProcessForm } from './process-form';
import { ProjectPassport } from './project-passport';

type Stage = 'process' | 'report' | 'passport';
const stages = [
  { id: 'process', label: 'Диагностика', icon: ClipboardList },
  { id: 'report', label: 'Отчёт', icon: BarChart3 },
  { id: 'passport', label: 'Паспорт проекта', icon: FileText },
] as const;

const emptySession: WizardSession = {
  draft: EMPTY_DRAFT, assumptions: defaultAssumptions, messages: [], missing: [], mode: null, demo: false, report: null, simulation: null,
};
const demoSession: WizardSession = { ...emptySession, draft: draftFromInput(DEMO_INPUT), demo: true };

export function Diagnostic() {
  const [session, setSession] = useState(emptySession);
  const [hydrated, setHydrated] = useState(false);
  const [stage, setStage] = useState<Stage>('process');
  const [mobilePane, setMobilePane] = useState<'chat' | 'facts'>('chat');
  const [settings, setSettings] = useState<AnalysisInput | null>(null);
  const [passport, setPassport] = useState<PassportResponse | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatCooldown, setChatCooldown] = useState(0);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [passportBusy, setPassportBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [passportError, setPassportError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const chatTask = useRef<AbortController | null>(null);
  const analysisTask = useRef<AbortController | null>(null);
  const passportTask = useRef<AbortController | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sendChat = useCallback(async (content: string, snapshot: WizardSession) => {
    chatTask.current?.abort();
    const controller = new AbortController();
    chatTask.current = controller;
    const message = { role: 'user', content } as const;
    const messages = [...snapshot.messages, message];
    const append = (current: WizardSession, reply: string): ChatMessage[] =>
      [...current.messages, { role: 'assistant' as const, content: reply }].slice(-100);
    setSession(current => ({ ...current, messages: messages.slice(-100), report: null, simulation: null }));
    setChatBusy(true);
    setChatError(null);

    try {
      const draft = { ...snapshot.draft, process: snapshot.draft.process?.trim() || null };
      const response = await requestChat({ messages: messages.slice(-12), draft }, controller.signal);
      if (controller.signal.aborted) return;
      setSession(current => ({
        ...current,
        messages: append(current, response.reply),
        draft: mergeChatDraft(current.draft, snapshot.draft, response.draft),
        mode: response.mode,
        missing: response.missing,
      }));
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiClientError && error.status === 429 && error.retryAfterSeconds) {
        setChatCooldown(error.retryAfterSeconds);
        setChatError(`${error.message} Повторите отправку через ${error.retryAfterSeconds} сек.`);
      } else if (!(error instanceof ApiClientError && [404, 405, 501, 503].includes(error.status))) {
        setChatError(errorMessage(error));
      }
      setSession(current => ({
        ...current, mode: 'offline', missing: [], messages: append(current, guidedQuestion(current.draft)),
      }));
    } finally {
      if (!controller.signal.aborted) setChatBusy(false);
    }
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const url = new URL(window.location.href);
      const demo = url.searchParams.has('demo');
      const starting = url.searchParams.has('start');
      const description = starting ? takeDescription() : '';
      const requestedVolume = Number(url.searchParams.get('volume'));
      const volume = demoVolumes.find(value => value === requestedVolume) ?? DEMO_INPUT.monthlyVolume;
      const initial = demo ? { ...demoSession, draft: { ...demoSession.draft, monthlyVolume: volume } } :
        starting ? { ...emptySession, draft: { ...EMPTY_DRAFT, process: description || null } } :
          restoreSession() ?? emptySession;

      if (demo || starting) window.history.replaceState(null, '', '/diagnostic');
      setSession(initial);
      setMobilePane(initial.demo ? 'facts' : 'chat');
      if (initial.report) setStage('report');
      setHydrated(true);
      if (!demo && description) void sendChat(description, initial);
    });

    return () => {
      cancelAnimationFrame(frame);
      chatTask.current?.abort();
      analysisTask.current?.abort();
      passportTask.current?.abort();
      if (debounce.current !== null) clearTimeout(debounce.current);
    };
  }, [sendChat]);

  useEffect(() => { if (hydrated) persistSession(session); }, [hydrated, session]);

  useEffect(() => {
    if (!chatCooldown) return;
    const timer = setTimeout(() => { setChatCooldown(0); setChatError(null); }, chatCooldown * 1000);
    return () => clearTimeout(timer);
  }, [chatCooldown]);

  useEffect(() => {
    if (stage !== 'process') {
      titleRef.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    }
  }, [stage]);

  function stopAnalysis() {
    analysisTask.current?.abort();
    if (debounce.current !== null) clearTimeout(debounce.current);
    debounce.current = null;
  }

  function clearPassport() {
    passportTask.current?.abort();
    setPassport(null);
    setPassportError(null);
    setPassportBusy(false);
  }

  function reset(next: WizardSession) {
    chatTask.current?.abort();
    stopAnalysis();
    clearPassport();
    setSession(next);
    setMobilePane(next.demo ? 'facts' : 'chat');
    setSettings(null);
    setChatBusy(false);
    setAnalysisBusy(false);
    setChatError(null);
    setAnalysisError(null);
    setStage('process');
  }

  function revise(changes: Partial<WizardSession>) {
    stopAnalysis();
    clearPassport();
    setSession(current => ({ ...current, ...changes, report: null, simulation: null }));
    setSettings(null);
    setAnalysisBusy(false);
    setAnalysisError(null);
  }

  function openProcess() {
    stopAnalysis();
    clearPassport();
    setSettings(null);
    setAnalysisBusy(false);
    setAnalysisError(null);
    setMobilePane('facts');
    setStage('process');
  }

  async function runAnalysis(input: AnalysisInput, controller: AbortController, base: boolean) {
    try {
      const { result } = await requestAnalysis({ input }, controller.signal);
      const report: Report = { input, result };
      if (controller.signal.aborted) return;
      if (base) {
        setSession(current => ({ ...current, report, simulation: null }));
        setSettings(null);
        setStage('report');
      } else {
        setSession(current => ({ ...current, simulation: report }));
      }
    } catch (error) {
      if (!controller.signal.aborted) setAnalysisError(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setAnalysisBusy(false);
    }
  }

  function startAnalysis(input: AnalysisInput, base: boolean) {
    stopAnalysis();
    clearPassport();
    const controller = new AbortController();
    analysisTask.current = controller;
    setAnalysisError(null);
    setAnalysisBusy(true);

    if (base) {
      void runAnalysis(input, controller, true);
    } else {
      setSettings(input);
      debounce.current = setTimeout(() => {
        debounce.current = null;
        void runAnalysis(input, controller, false);
      }, 320);
    }
  }

  function confirm() {
    const { process, monthlyVolume, minutesPerItem, hourlyCost, budget, readiness } = session.draft;
    if (!process?.trim() || monthlyVolume === null || minutesPerItem === null || hourlyCost === null || budget === null) {
      setAnalysisError('Заполните название процесса и четыре числовых поля.');
      return;
    }
    const input = { ...session.assumptions, process: process.trim(), monthlyVolume, minutesPerItem, hourlyCost, budget, readiness };
    startAnalysis(input, true);
  }

  const report = session.report ? session.simulation ?? session.report : null;

  async function openPassport() {
    if (!report || analysisBusy || analysisError) return;
    setStage('passport');
    if (passport || passportBusy) return;
    setPassportError(null);
    setPassportBusy(true);
    const controller = new AbortController();
    passportTask.current = controller;
    try {
      const response = await requestPassport({ input: report.input }, controller.signal);
      if (!controller.signal.aborted) setPassport(response);
    } catch (error) {
      if (!controller.signal.aborted) setPassportError(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setPassportBusy(false);
    }
  }

  const title = stage === 'report' ? 'Аналитический отчёт' : stage === 'passport' ? 'Паспорт проекта' : 'Диагностика процесса';
  const subtitle = stage === 'process' ? 'Опишите задачу и подтвердите исходные данные для оценки.' : report?.input.process;

  return (
    <>
      <header className="site-header print-hidden"><div className="site-shell header-inner">
        <Brand /><button type="button" className="button button-outline" disabled={!hydrated} onClick={() => reset(emptySession)}><RotateCcw size={16} aria-hidden="true" /> Новый проект</button>
      </div></header>
      <main className="site-shell workspace" id="main">
        <div className="workspace-top print-hidden">
          <Link className="back-link" href="/"><ArrowLeft size={17} aria-hidden="true" /> На главную</Link>
          <nav aria-label="Этапы диагностики" className="breadcrumbs">
            {stages.map(({ id, label, icon: Icon }, index) => (
              <span className="breadcrumb" key={id}>
                {index > 0 && <ArrowRight size={13} className="breadcrumb-divider" aria-hidden="true" />}
                <button type="button" aria-current={id === stage ? 'step' : undefined}
                  disabled={id === stage || (id !== 'process' && !report) || (id === 'passport' && (analysisBusy || !!analysisError))}
                  onClick={() => {
                    if (id === 'process') openProcess();
                    if (id === 'report') setStage('report');
                    if (id === 'passport') void openPassport();
                  }}><Icon size={16} aria-hidden="true" /> {label}</button>
              </span>
            ))}
          </nav>
        </div>
        <div className="workspace-heading">
          <div><h1 tabIndex={-1} ref={titleRef}>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
          {stage === 'process' && hydrated && !session.demo &&
            <button type="button" className="button button-outline" onClick={() => reset(demoSession)}><Play size={16} aria-hidden="true" /> Загрузить демо</button>}
        </div>
        {!hydrated && <p role="status">Открываем диагностику…</p>}
        {hydrated && stage === 'process' && <>
          {session.demo && <InlineNotice><strong>Демо-кейс.</strong> Заявки и исходные цифры приведены для примера.</InlineNotice>}
          <div className="mobile-panes" role="group" aria-label="Вид диагностики">
            <button type="button" aria-controls="diagnostic-chat" aria-pressed={mobilePane === 'chat'} onClick={() => setMobilePane('chat')}>Диалог</button>
            <button type="button" aria-controls="diagnostic-facts" aria-pressed={mobilePane === 'facts'} onClick={() => setMobilePane('facts')}>Карточка</button>
          </div>
          <div className="diagnostic-grid" data-mobile-pane={mobilePane}>
            <ChatPanel messages={session.messages} mode={session.mode} pending={chatBusy} rateLimited={chatCooldown > 0} error={chatError} demo={session.demo}
              onSend={content => { revise({}); void sendChat(content, session); }} />
            <ProcessForm draft={session.draft} assumptions={session.assumptions} missing={session.missing}
              updateDraft={draft => revise({ draft })} updateAssumptions={assumptions => revise({ assumptions })}
              onConfirm={confirm} pending={analysisBusy || chatBusy} error={analysisError} mode={session.mode} />
          </div>
        </>}
        {hydrated && stage === 'report' && report && session.report && <AnalysisReport report={report} settings={settings ?? report.input} original={session.report.input}
          demo={session.demo} pending={analysisBusy} error={analysisError} update={input => startAnalysis(input, false)}
          retry={() => startAnalysis(settings ?? report.input, false)}
          reset={() => { if (session.report) startAnalysis(session.report.input, false); }}
          openPassport={() => void openPassport()} />}
        {hydrated && stage === 'passport' && report && <ProjectPassport data={passport}
          error={passportError} pending={passportBusy} retry={() => void openPassport()} back={() => setStage('report')} />}
      </main>
    </>
  );
}
