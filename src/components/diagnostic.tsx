'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, BarChart3, ClipboardList, FileText, LayoutDashboard, Moon, Plus, Sun, MessageCircle, ListOrdered } from 'lucide-react';
import Link from 'next/link';
import { ApiClientError } from '@/shared/api-client';
import { DEMO_INPUT, EMPTY_DRAFT, type AnalysisInput, type ChatMessage, type PassportResponse } from '@/shared/contracts';
import type { ProjectProfile } from '@/shared/matching';
import { projectProfileSchema } from '@/shared/project-schema';
import { PROJECT_LABELS, projectMissingFields } from '@/shared/project-fields';
import { errorMessage, requestAnalysis, requestChat, requestPassport } from '@/lib/client/api';
import {
  defaultAssumptions, demoVolumes, draftFromInput, guidedDraft, mergeChatDraft, persistSession,
  restoreSession, takeDescription, mergeProjectDraft, type Report, type WizardSession,
} from '@/lib/client/diagnostic';
import { AnalysisReport } from './analysis-report';
import { Brand } from './brand';
import { ChatPanel, ProcessForm } from './process-form';
import { ProjectPassport } from './project-passport';
import { QuickInterview } from './quick-interview';
import { ProjectOverview } from './project-overview';

const views = [
  { id: 'quick', label: 'По шагам', icon: ListOrdered },
  { id: 'chat', label: 'Чат', icon: MessageCircle },
  { id: 'facts', label: 'Все данные', icon: ClipboardList },
] as const;
type InterviewView = (typeof views)[number]['id'];
type Stage = 'overview' | 'process' | 'report' | 'passport';
const stages = [
  { id: 'overview', label: 'Обзор', mobileLabel: 'Обзор', icon: LayoutDashboard },
  { id: 'process', label: 'Диагностика', mobileLabel: 'Анализ', icon: ClipboardList },
  { id: 'report', label: 'Сравнение', mobileLabel: 'Сравнение', icon: BarChart3 },
  { id: 'passport', label: 'Паспорт проекта', mobileLabel: 'Паспорт', icon: FileText },
] as const;

const emptySession: WizardSession = {
  draft: EMPTY_DRAFT, assumptions: defaultAssumptions, messages: [], missing: [], mode: null, demo: false, report: null, simulation: null,
  projectEnabled: false, projectDraft: {},
};
const demoSession: WizardSession = { ...emptySession, draft: draftFromInput(DEMO_INPUT), demo: true };

export function Diagnostic() {
  const [session, setSession] = useState(emptySession);
  const [hydrated, setHydrated] = useState(false);
  const [stage, setStage] = useState<Stage>('overview');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [pane, setPane] = useState<InterviewView>('quick');
  const [revision, setRevision] = useState(0);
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

    function showQuestionnaire(mode: 'guided' | 'offline') {
      setSession(current => ({
        ...current, mode, missing: [],
        draft: guidedDraft(current.draft, snapshot.draft, content),
        messages: append(current, 'Сейчас доступна анкета без ИИ. Укажите ответы по одному.'),
      }));
    }

    try {
      const draft = { ...snapshot.draft, process: snapshot.draft.process?.trim() || null };
      const response = await requestChat({ messages: messages.slice(-12), draft, ...(snapshot.projectEnabled ? { projectDraft: snapshot.projectDraft } : {}) }, controller.signal);
      if (controller.signal.aborted) return;
      if (response.mode === 'guided') return showQuestionnaire('guided');
      setSession(current => ({
        ...current,
        messages: append(current, response.reply),
        draft: mergeChatDraft(current.draft, snapshot.draft, response.draft),
        mode: response.mode,
        missing: response.missing,
        projectDraft: current.projectEnabled && response.projectDraft
          ? mergeProjectDraft(current.projectDraft, snapshot.projectDraft, response.projectDraft) : current.projectDraft,
      }));
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiClientError && error.status === 429 && error.retryAfterSeconds) {
        setChatCooldown(error.retryAfterSeconds);
        setChatError(`${error.message} Повторите отправку через ${error.retryAfterSeconds} сек.`);
      } else if (!(error instanceof ApiClientError && [404, 405, 501, 503].includes(error.status))) {
        setChatError(errorMessage(error));
      }
      showQuestionnaire('offline');
    } finally {
      if (!controller.signal.aborted) setChatBusy(false);
    }
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const url = new URL(window.location.href);
      const demo = url.searchParams.has('demo');
      const starting = url.searchParams.has('start');
      const review = url.searchParams.has('review');
      const beginning = review || url.searchParams.has('begin');
      const description = starting ? takeDescription() : '';
      const requestedVolume = Number(url.searchParams.get('volume'));
      const volume = demoVolumes.find(value => value === requestedVolume) ?? DEMO_INPUT.monthlyVolume;
      const saved = restoreSession();
      const initial = demo ? { ...demoSession, draft: { ...demoSession.draft, monthlyVolume: volume } } :
        starting ? { ...emptySession, draft: { ...EMPTY_DRAFT, process: description || null } } :
          beginning && saved?.demo ? emptySession : saved ?? emptySession;

      if (demo || starting || beginning) window.history.replaceState(null, '', '/diagnostic');
      setSession(initial);
      setPane(review || initial.demo ? 'facts' : starting || initial.mode === 'llm' ? 'chat' : 'quick');
      if (beginning || starting) setStage('process');
      else if (initial.report) setStage('report');
      try { if (localStorage.getItem('rassa:workspace-theme') === 'dark') setTheme('dark'); } catch { /* Optional preference. */ }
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
    if (!hydrated) return;
    titleRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [hydrated, stage]);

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

  function reset(next: WizardSession, target: Stage = 'process') {
    chatTask.current?.abort();
    stopAnalysis();
    clearPassport();
    setSession(next);
    setPane(next.demo ? 'facts' : 'quick');
    setRevision(value => value + 1);
    setSettings(null);
    setChatBusy(false);
    setAnalysisBusy(false);
    setChatError(null);
    setAnalysisError(null);
    setStage(target);
  }

  function revise(changes: Partial<WizardSession>) {
    stopAnalysis();
    clearPassport();
    const processChanged = changes.draft !== undefined && changes.draft.process !== session.draft.process;
    if (processChanged) { chatTask.current?.abort(); setChatBusy(false); }
    setSession(current => ({ ...current, ...changes, ...(processChanged ? { projectDraft: {} } : {}), report: null, simulation: null }));
    setSettings(null);
    setAnalysisBusy(false);
    setAnalysisError(null);
  }

  function openProcess(view?: InterviewView) {
    stopAnalysis();
    clearPassport();
    setSettings(null);
    setAnalysisBusy(false);
    setAnalysisError(null);
    setPane(view ?? (session.demo || session.report ? 'facts' : session.mode === 'llm' ? 'chat' : 'quick'));
    setStage('process');
  }

  function changeView(next: InterviewView) {
    setPane(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function runAnalysis(input: AnalysisInput, controller: AbortController, base: boolean, project?: ProjectProfile) {
    try {
      const { result } = await requestAnalysis({ input }, controller.signal);
      const report: Report = { input, result, ...(project ? { project } : {}) };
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

  function startAnalysis(input: AnalysisInput, base: boolean, project?: ProjectProfile) {
    stopAnalysis();
    clearPassport();
    const controller = new AbortController();
    analysisTask.current = controller;
    setAnalysisError(null);
    setAnalysisBusy(true);

    if (base) {
      void runAnalysis(input, controller, true, project);
    } else {
      setSettings(input);
      debounce.current = setTimeout(() => {
        debounce.current = null;
        void runAnalysis(input, controller, false, session.report?.project);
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
    if (session.projectEnabled) {
      const missing = projectMissingFields(session.projectDraft);
      if (missing.length) { setAnalysisError(`Уточните требования: ${missing.map(key => PROJECT_LABELS[key]).join(', ')}.`); return; }
      const profile = projectProfileSchema.safeParse(session.projectDraft);
      if (!profile.success) { setAnalysisError('Проверьте требования: числовые значения, списки и соответствие KPI выбранной задаче.'); return; }
      startAnalysis(input, true, profile.data);
    } else startAnalysis(input, true);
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
      const response = await requestPassport({ input: report.input, ...(report.project ? { project: report.project } : {}) }, controller.signal);
      if (!controller.signal.aborted) setPassport(response);
    } catch (error) {
      if (!controller.signal.aborted) setPassportError(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setPassportBusy(false);
    }
  }

  const projectName = session.draft.process?.trim() || 'Новый проект';
  const titles = { overview: session.draft.process?.trim() || 'Обзор проекта', process: 'Диагностика процесса', report: 'Сравнение вариантов', passport: 'Паспорт проекта' };
  const subtitle = stage === 'report' ? 'Горизонт прогноза 12 месяцев' : stage === 'passport' ? report?.input.process : (session.demo ? 'Демонстрационный проект' : null);

  function switchTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try { localStorage.setItem('rassa:workspace-theme', next); } catch { /* Optional preference. */ }
  }

  return (
    <div className="workspace-shell" data-theme={theme}>
      <header className="workspace-header print-hidden">
        <Brand />
        <p className="project-crumb">Проекты <span aria-hidden="true">/</span> <strong>{projectName}</strong></p>
        <div className="workspace-tools">
          {session.demo && <span className="workspace-tag">Демопроект</span>}
          <button type="button" className="mobile-new" aria-label="Новый проект" disabled={!hydrated} onClick={() => reset(emptySession)}>
            <Plus size={19} aria-hidden="true" />
          </button>
          <button type="button" className="theme-toggle" aria-label={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'} onClick={switchTheme}>
            {theme === 'light' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
          </button>
        </div>
      </header>
      <aside className="workspace-rail print-hidden">
          <div className="rail-brand"><p>{projectName}</p></div>
          <nav aria-label="Этапы диагностики" className="workspace-steps">
            {stages.map(({ id, label, mobileLabel, icon: Icon }) => (
                <button key={id} type="button" aria-current={id === stage ? 'step' : undefined}
                  disabled={!hydrated || id === stage || ((id === 'report' || id === 'passport') && !report) || (id === 'passport' && (analysisBusy || !!analysisError))}
                  onClick={() => {
                    if (id === 'overview') setStage('overview');
                    if (id === 'process') openProcess();
                    if (id === 'report') setStage('report');
                    if (id === 'passport') void openPassport();
                  }}><Icon size={17} aria-hidden="true" /> <span className="step-desktop">{label}</span><span className="step-mobile">{mobileLabel}</span></button>
            ))}
          </nav>
          <div className="rail-actions">
            <button type="button" className="rail-new" disabled={!hydrated} onClick={() => reset(emptySession)}><Plus size={19} aria-hidden="true" /> Новый проект</button>
            <Link className="rail-home" href="/">На главную <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </div>
      </aside>
      <main className="workspace" id="main">
        <div className={stage === 'process' ? 'sr-only' : 'workspace-heading'}>
          <div><h1 tabIndex={-1} ref={titleRef}>{titles[stage]}</h1>{subtitle && <p>{subtitle}</p>}</div>
        </div>
        {!hydrated && <p role="status">Открываем диагностику…</p>}
        {hydrated && stage === 'overview' && <ProjectOverview draft={session.draft} demo={session.demo} hasReport={!!report}
          onStart={() => openProcess()} onOpenFacts={() => openProcess('facts')} onOpenDemo={() => reset(demoSession, 'overview')} />}
        {hydrated && stage === 'process' && <>
          <div className="interview-views" role="group" aria-label="Вид диагностики">
            {views.map(({ id, label, icon: Icon }) => (
              <button type="button" key={id} aria-pressed={pane === id} onClick={() => changeView(id)}>
                <Icon size={17} aria-hidden="true" />{label}
              </button>
            ))}
          </div>
          <div className="diagnostic-grid" key={revision}>
            {pane === 'quick' && <QuickInterview draft={session.draft} updateDraft={draft => revise({ draft })} onReview={() => changeView('facts')} />}
            {pane === 'chat' && <ChatPanel messages={session.messages} mode={session.mode} pending={chatBusy} rateLimited={chatCooldown > 0}
              draft={session.draft} updateDraft={draft => revise({ draft })} error={chatError} demo={session.demo}
              onOpenFacts={() => changeView('facts')} onSend={content => { revise({}); void sendChat(content, session); }} />}
            {pane === 'facts' && <ProcessForm draft={session.draft} assumptions={session.assumptions} missing={session.missing}
              updateDraft={draft => revise({ draft })} updateAssumptions={assumptions => revise({ assumptions })}
              onConfirm={confirm} pending={analysisBusy || chatBusy} error={analysisError} mode={session.mode}
              projectEnabled={session.projectEnabled} projectDraft={session.projectDraft}
              enableProject={projectEnabled => { chatTask.current?.abort(); setChatBusy(false); revise({ projectEnabled }); }}
              updateProject={projectDraft => revise({ projectDraft })} />}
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
    </div>
  );
}
