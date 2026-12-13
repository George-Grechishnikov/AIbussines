'use client';

import { describesTables, spreadsheet } from '@/shared/work-topic';
import { recognizer, useConversation, type Speech } from './use-conversation';
import { speechError } from '@/lib/client/local-speech';
import { dataQuality } from '@/core/data-quality';
import { cancelLabel, helpLabel, indirectHint, indirectStep, indirectAnswer, unknown, updateSources } from '@/lib/client/indirect';
import { factKeys, type Sources } from '@/shared/fact-sources';
import { breakEvenText } from '@/core/break-even';
import { lossBreakdown, lossAnswer, lossReview, lossStep, suggestedKinds } from '@/lib/client/loss-interview';
import { effectLabels } from '@/shared/effects';
import { followUp } from '@/lib/client/dialogue';
import { ChatVortex } from './chat-vortex';
import { Brand, BrandMark } from './brand';
import { useChatSidebar } from './use-chat-sidebar';
import { ChatLine, ReviewFacts } from './chat-thread';
import Link from 'next/link';
import { ChatMetrics } from './chat-metrics';
import { ChatMarketplace, ChatPassportArchive, ChatWorkspaceTabs, focusWorkspaceTab, type PassportEntry, type WorkspaceTab } from './chat-project-panels';
import { consult, isQuestion } from '@/lib/client/consultation';
import { chatIntent, assistantText, introductionReply, reviewReady, asksGoal, fromDescription, history, localReply, promptFor, skip } from '@/lib/client/brief';
import { nextStep, reviewText } from '@/lib/client/interview';
import { projectStep } from '@/lib/client/project-interview';
import { inputSchema, projectProfileSchema } from '@/lib/client/schemas';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, AudioLines, Box, ChartNoAxesColumn, ChevronDown, FileText,
  Lightbulb, PanelLeft, Store, Moon, Sun, Mic, Paperclip, Plus, ScanLine, Square, X,
} from 'lucide-react';
import { errorMessage, requestAnalysis, requestChat, requestChatMatches, requestChatPassport } from '@/lib/client/api';
import { EMPTY_DRAFT, type ChatMessage } from '@/shared/contracts';
import type { ProjectProfile } from '@/shared/matching';
import { appendChatPassport, factFields, projectCanRun, recommendationTitles, reportKey, rubles, type Report, type WizardSession } from '@/lib/client/diagnostic';

const examples = [
  { icon: AudioLines, name: 'Обработка заявок', text: 'У нас сеть стоматологий. Администраторы пропускают входящие заявки. Как сократить потери?' },
  { icon: FileText, name: 'Документооборот', text: 'Бухгалтеры вручную проверяют 800 счетов в месяц. На каждый уходит 12 минут. Что можно автоматизировать?' },
  { icon: ScanLine, name: 'Контроль качества', text: 'На ферме нужно обнаруживать 95% дефектов яблок. Нужна студия с опытом в сельском хозяйстве.' },
];
type VectorChatProps = {
  provider: string;
  localSpeech: boolean;
  neuralVoice: boolean;
  initialSession: WizardSession;
  saveSession: (session: WizardSession) => void;
  onNewChat: () => void;
  historyPanel: (onSelect: () => void) => ReactNode;
  accountName: string;
  theme: 'light' | 'dark';
  switchTheme: () => void;
  passports: PassportEntry[];
  activeChatId: string;
  chatTitle: string;
};

export function VectorChat({ provider, localSpeech, neuralVoice, initialSession, saveSession, onNewChat, historyPanel,
  passports, activeChatId, chatTitle, accountName, theme, switchTheme }: VectorChatProps) {
  const sidebar = useChatSidebar();
  const [calculating, setCalculating] = useState(false);
  const [tabs, setTabs] = useState<WorkspaceTab[]>(['chat']);
  const [tab, selectTab] = useState<WorkspaceTab>('chat');
  const [passportWaiting, setPassportWaiting] = useState(false);
  const [passportError, setPassportError] = useState('');
  const [matching, setMatching] = useState(false);
  const [matchError, setMatchError] = useState('');
  const [showComparison, setShowComparison] = useState(false);
  const [session, setSession] = useState(() => initialSession.draft.process && !initialSession.messages.length
    ? { ...initialSession, messages: [...history(initialSession), { role: 'assistant' as const, content: promptFor(initialSession) }] }
    : initialSession);
  const goalChoices = session.goalChoices ?? [];
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  const comparison = useRef<HTMLDivElement>(null);
  const exampleMenu = useRef<HTMLDivElement>(null);
  const exampleButton = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [dictation, setDictation] = useState<'idle' | 'starting' | 'recording' | 'processing'>('idle');
  const listening = dictation !== 'idle';
  const [meter, setMeter] = useState({ level: 0, seconds: 0 });
  const [menu, setMenu] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const scrollOnReturn = useRef(false);
  const panelToggle = useRef<HTMLButtonElement>(null);
  const task = useRef<AbortController | null>(null);
  const speech = useRef<Speech | null>(null);
  const voice = useConversation(send, setNotice, busy || calculating || matching || passportWaiting, localSpeech, neuralVoice);
  const waiting = busy || calculating || matching || passportWaiting;
  const active = session.messages.some(message => message.role === 'user') || !!session.draft.process;
  const step = nextStep(session);
  const projectQuestion = session.collectingProject ? projectStep(session.projectDraft, session.simulation ?? session.report) : undefined;
  const losses = reviewReady(session) && !session.report ? lossStep(session) : undefined;
  const indirect = indirectStep(session);
  const canEstimate = !session.report && !projectQuestion && !asksGoal(session) && step.kind === 'number';
  const question = projectQuestion ?? losses ?? indirect ?? step;
  const ready = reviewReady(session) && !session.report && !losses;
  const currentReport = session.simulation ?? session.report;
  const currentKey = currentReport ? reportKey(currentReport) : undefined;
  const canMatch = projectCanRun(currentReport);
  const market = session.marketplace?.key === currentKey && canMatch ? session.marketplace?.data : undefined;
  const collected = factFields.filter(({ key }) => session.draft[key] !== null).length;
  const [retry, setRetry] = useState<{ previous: WizardSession; content: string } | null>(null);

  useEffect(() => () => {
    task.current?.abort();
    speech.current?.abort();
  }, []);
  useEffect(() => {
    if (!menu) return;
    function dismiss(event: Event) {
      if (!exampleMenu.current?.contains(event.target as Node)) setMenu(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu(false);
        exampleButton.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  useLayoutEffect(() => {
    const input = field.current;
    if (!input || CSS.supports('field-sizing', 'content')) return;
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
  }, [text, tab, sidebar.width]);

  function scrollToLatest() {
    const current = thread.current;
    if (!current) return;
    if (current.offsetParent === null) {
      scrollOnReturn.current = true;
      return;
    }
    scrollOnReturn.current = false;
    const target = comparison.current;
    if (target?.dataset.open === 'true') {
      current.scrollTop += target.getBoundingClientRect().top - current.getBoundingClientRect().top - 12;
    } else current.scrollTop = current.scrollHeight;
  }

  useLayoutEffect(scrollToLatest, [session.messages, waiting, showComparison, notice]);
  useLayoutEffect(() => {
    if (tab === 'chat' && scrollOnReturn.current) scrollToLatest();
  }, [tab]);

  function closePanel() {
    sidebar.closeMobile();
    panelToggle.current?.focus();
  }

  function openTab(next: WorkspaceTab) {
    if (sidebar.mobileOpen) sidebar.closeMobile();
    setTabs(open => open.includes(next) ? open : [...open, next]);
    selectTab(next);
    focusWorkspaceTab(next);
  }

  function closeTab(closing: WorkspaceTab) {
    if (closing === 'chat') return;
    const remaining = tabs.filter(item => item !== closing);
    setTabs(remaining);
    const next = closing === tab ? remaining[remaining.length - 1] : tab;
    selectTab(next);
    focusWorkspaceTab(next);
  }

  function record(next: WizardSession, question: string, goalChoices?: string[]) {
    setRetry(null);
    const messages: ChatMessage[] = [...next.messages, { role: 'assistant' as const, content: question }].slice(-100);
    const updated = updateSources(session, { ...next, messages, goalChoices }, next.messages.at(-1)?.content);
    const review = reviewReady(next) && !next.report && !next.lossDraft;
    if (review && !next.effects?.length && next.projectDraft.task) {
      messages[messages.length - 1].content += '\nМожно также оценить «' + effectLabels[suggestedKinds(next)[0]] + '». Если не знаете будущие показатели, я покажу три сценария.';
    }
    voice.reply(review ? question + ' ' + reviewText(next.draft) + ' ' + lossReview(next.effects) + '. Для расчёта скажите «Подтверждаю расчёт».' : question);
    keep(updated);
    setNotice('');
    return updated;
  }

  function keep(next: WizardSession) {
    setSession(next);
    saveSession(next);
  }

  function edit(changes: Partial<WizardSession>) {
    setRetry(null);
    const next = updateSources(session, { ...session, ...changes, report: null, simulation: null, collectingProject: false });
    if (nextStep(next).question !== step.question || session.report) advance(next);
    else {
      keep(next);
    }
    setMatchError('');
  }

  function advance(next: WizardSession) {
    record(next, promptFor(next));
  }

  async function interview(next: WizardSession, signal: AbortSignal) {
    const result = await followUp(next, signal);
    if (signal.aborted) return;
    record({ ...next, discovery: result.discovery }, result.reply, 'choices' in result ? result.choices : undefined);
  }

  async function send(answer = text) {
    const content = answer.trim();
    if (!content || listening || busy || calculating || matching || passportWaiting) return;
    if (ready && /^подтверждаю расч[её]т[.!]?$/i.test(content)) return calculate();
    const messages: ChatMessage[] = [...history(session), { role: 'user' as const, content }].slice(-99);
    const pending = { ...session, messages };
    setRetry(null);
    setNotice('');
    setMenu(false);
    setShowComparison(false);
    if (!session.report && !projectQuestion && session.draft.process && describesTables(content)
      && !spreadsheet.pattern.test(session.draft.process) && !indirect && !losses) {
      const corrected = { ...session, draft: { ...session.draft, process: null, monthlyVolume: null, minutesPerItem: null },
        objective: undefined, skipObjective: false, context: session.context?.split('Направление диагностики:')[0] };
      await askModel(corrected, content);
      return;
    }
    const structuredStep = projectQuestion || indirect || losses;
    const intent = structuredStep
      ? (isQuestion(content) && !question.choices.some(choice => choice === content) ? 'answer' : undefined)
      : chatIntent(session, content);
    if (intent) {
      const controller = new AbortController();
      task.current = controller;
      setText('');
      setBusy(true);
      setSession(pending);
      try {
        const currentQuestion = structuredStep?.question ?? promptFor(session);
        const answer = await consult(session, content, intent, controller.signal, currentQuestion);
        if (!controller.signal.aborted) {
          const updated: WizardSession = {
            ...pending, mode: answer ? 'llm' : 'offline',
            ...(intent === 'answer' ? {} : { introduction: intent, skipObjective: intent === 'skip' }),
          };
          record(updated, answer || assistantText(updated, answer, intent === 'answer'));
        }
      } finally { if (!controller.signal.aborted) setBusy(false); }
      return;
    }
    const hint = canEstimate && !indirect && step.kind === 'number' ? indirectHint(step.fact.key, content) : undefined;
    if (canEstimate && step.kind === 'number' && (hint || indirect || content === helpLabel || unknown.test(content))) {
      if (content === cancelLabel || (indirect && unknown.test(content))) {
        setText('');
        const next = { ...pending, indirect: undefined };
        record(next, 'Можно указать примерное значение и уточнить его перед расчётом. ' + promptFor(next));
        return;
      }
      if (!indirect) {
        setText('');
        const next = { ...pending, indirect: hint ?? { key: step.fact.key } };
        record(next, indirectStep(next)!.question);
        return;
      }
      const answer = indirectAnswer(pending, content);
      if (!answer) {
        setNotice('Проверьте число и единицы. Для деления нужно значение больше нуля. ' + indirect.question);
        return;
      }
      setText('');
      record(answer.session, answer.note + (indirectStep(answer.session)?.question ?? promptFor(answer.session)));
      return;
    }
    if (losses) {
      const updated = lossAnswer(pending, content);
      if (!updated) {
        setNotice(session.lossDraft?.kind ? 'Введите одно неотрицательное число в указанных единицах. Проценты — от 0 до 100.' : 'Выберите показатель кнопкой под вопросом.');
        return;
      }
      setText('');
      const skipped = !updated.lossDraft && !updated.effects;
      const note = skipped ? 'Без исходного показателя и цены рассчитаю окупаемость по экономии времени. ' : '';
      record(updated, note + (lossStep(updated)?.question ?? promptFor(updated)));
      return;
    }
    if (projectQuestion) {
      const profile = projectQuestion.answer(content);
      if (profile) {
        setText('');
        await resolveRequirements(pending, profile);
        return;
      }
    }
    const direct = localReply(session, content);
    const localQuestion = session.discovery && content === 'Перейдём к цифрам';
    if (!projectQuestion && (direct || localQuestion)) {
      setText('');
      const next = { ...pending, ...direct, discovery: false };
      const nextQuestion = nextStep(next);
      if (provider.startsWith('Ollama') && !next.report && next.draft.process && !next.indirect && !reviewReady(next)
        && (nextQuestion.kind === 'number' || nextQuestion.kind === 'readiness')) {
        const controller = new AbortController();
        task.current = controller;
        setBusy(true);
        setSession(pending);
        try { await interview(next, controller.signal); }
        finally { if (!controller.signal.aborted) setBusy(false); }
      } else advance(next);
      return;
    }
    await askModel(session, content);
  }

  async function askModel(previous: WizardSession, content: string) {
    const messages: ChatMessage[] = [...history(previous), { role: 'user' as const, content }].slice(-99);
    const pending = { ...previous, messages };
    setRetry(null);
    setNotice('');
    const controller = new AbortController();
    task.current = controller;
    setSession(pending);
    setBusy(true);
    setText('');
    try {
      const response = await requestChat({
        messages: [ ...(previous.context ? [{ role: 'user' as const, content: 'Контекст бизнеса: ' + previous.context.slice(0, 500) }] : []), ...messages.slice(-11) ], draft: previous.draft, projectDraft: previous.projectDraft,
      }, controller.signal);
      if (controller.signal.aborted) return;
      if (response.mode === 'guided') {
        fallback(previous, pending, content, 'guided');
        return;
      }
      const parsed = projectQuestion ? { draft: response.draft } : fromDescription(previous, content, response.draft);
      const changed = JSON.stringify(parsed.draft) !== JSON.stringify(previous.draft);
      const projectDraft = ('projectDraft' in parsed && parsed.projectDraft) || response.projectDraft || previous.projectDraft;
      const next = {
        ...pending, ...parsed, mode: response.mode, missing: response.missing, projectDraft,
        projectEnabled: Boolean(response.project), simulation: changed ? null : previous.simulation, report: changed ? null : previous.report,
      };
      if (projectQuestion && !changed) {
        await resolveRequirements(next, projectDraft);
      } else {
        const updated = { ...next, collectingProject: false, discovery: false };
        if (next.report) record(updated, next.report.result.reasons.join('\n'));
        else if (provider.startsWith('Ollama') && updated.draft.process &&
          (asksGoal(updated) || nextStep(updated).kind !== 'review')) {
          await interview(updated, controller.signal);
        } else record(updated, introductionReply(updated, response.reply));
      }
    } catch {
      if (!controller.signal.aborted) fallback(previous, pending, content, 'offline');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function fallback(previous: WizardSession, pending: WizardSession, content: string, mode: 'guided' | 'offline') {
    const parsed = fromDescription(previous, content);
    const next = { ...pending, mode, ...parsed, discovery: false, report: null, simulation: null };
    if (projectQuestion) record(next, projectQuestion.question);
    else if (pending.report) record(pending, pending.report.result.reasons.join('\n'));
    else advance(next);
    setRetry({ previous, content });
    setNotice('ИИ не обработал сообщение. Продолжайте по шагам или повторите запрос.');
  }

  async function calculate() {
    setRetry(null);
    const sources: Sources = {};
    for (const key of factKeys) sources[key] = session.sources?.[key] ?? (session.demo ? 'demo' : 'reported');
    const parsed = inputSchema.safeParse({ ...session.draft, ...session.assumptions, effects: session.effects, sources });
    if (!parsed.success || busy || calculating || matching || passportWaiting || !ready) return;
    const controller = new AbortController();
    task.current = controller;
    setCalculating(true);
    setNotice('');
    try {
      const input = parsed.data;
      const { result } = await requestAnalysis({ input }, controller.signal);
      if (controller.signal.aborted) return;
      const profile = projectProfileSchema.safeParse(session.projectDraft);
      const report = { input, result, project: profile.success ? profile.data : undefined };
      const quality = dataQuality(input, result);
      const selected = result.variants.find(v => v.strategy === result.recommendation);
      const value = selected && selected.strategy !== 'baseline'
        ? 'Чистый эффект за первый год — ' + rubles.format(selected.base.netYear) + '.' : '';
      const updated = record({ ...session, report, simulation: null, marketplace: undefined,
        messages: [...session.messages, { role: 'user', content: 'Подтверждаю расчёт' }] },
        [recommendationTitles[result.recommendation], value, result.reasons[0], quality.summary, quality.sensitivity, quality.assumptions,
          lossBreakdown(input.monthlyVolume, input.effects),
          ...(['automation', 'ai'] as const).map(strategy => {
            const variant = result.variants.find(item => item.strategy === strategy);
            const estimated = input.effects?.some(effect => effect.estimated?.includes(strategy));
            const range = estimated && variant
              ? ' Гипотезы чистого эффекта за год от осторожной до оптимистичной — ' +
                [variant.conservative, variant.base, variant.optimistic].map(item => rubles.format(item.netYear)).join(' / ') + '.'
              : '';
            const name = strategy === 'automation' ? 'Обычная автоматизация' : 'ИИ';
            return name + ' · ' + breakEvenText(input, strategy) + range;
          })].filter(Boolean).join('\n'));
      setShowComparison(true);
      await buildPassport(updated, report, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setCalculating(false);
    }
  }

  async function simulate(monthlyVolume: number | null) {
    if (!session.report || busy || calculating || listening || matching || passportWaiting) return;
    if (monthlyVolume === null || monthlyVolume === session.report.input.monthlyVolume) {
      const updated = { ...session, simulation: null };
      keep(updated);
      return;
    }
    const input = inputSchema.safeParse({ ...session.report.input, monthlyVolume,
      sources: { ...session.report.input.sources, monthlyVolume: 'simulated' } });
    if (!input.success) return;
    const controller = new AbortController();
    task.current = controller;
    setCalculating(true);
    setNotice('');
    try {
      const { result } = await requestAnalysis({ input: input.data }, controller.signal);
      if (controller.signal.aborted) return;
      const updated = { ...session, simulation: { ...session.report, input: input.data, result } };
      keep(updated);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setCalculating(false);
    }
  }

  async function resolveRequirements(snapshot: WizardSession, projectDraft: Partial<ProjectProfile>) {
    const next = projectStep(projectDraft, snapshot.simulation ?? snapshot.report);
    if (next) {
      record({ ...snapshot, projectDraft, collectingProject: true }, next.question);
      return;
    }
    const parsed = projectProfileSchema.safeParse(projectDraft);
    if (!parsed.success) {
      setNotice('Проверьте требования проекта и целевой показатель.');
      return;
    }
    const updated = record({ ...snapshot, projectDraft, collectingProject: false, projectEnabled: true,
      report: snapshot.report ? { ...snapshot.report, project: parsed.data } : null,
      simulation: snapshot.simulation ? { ...snapshot.simulation, project: parsed.data } : null,
    }, 'Требования собраны. Подбираю исполнителей для этого проекта.');
    await loadMatches(updated);
  }

  function matchProject() {
    if (!canMatch || busy || calculating || matching || passportWaiting) return;
    if (currentReport?.project) {
      void loadMatches(session);
      return;
    }
    setShowComparison(false);
    openTab('chat');
    const next = projectStep(session.projectDraft, session.simulation ?? session.report);
    if (next) record({ ...session, collectingProject: true }, next.question);
    else void resolveRequirements(session, session.projectDraft);
  }

  async function loadMatches(snapshot: WizardSession) {
    const report = snapshot.simulation ?? snapshot.report;
    if (!report?.project || !projectCanRun(report)) return;
    const controller = new AbortController();
    task.current = controller;
    setMatching(true);
    setMatchError('');
    try {
      const withPassport = await buildPassport(snapshot, report, controller.signal);
      if (controller.signal.aborted) return;
      const data = await requestChatMatches({ input: report.input, project: report.project }, controller.signal);
      if (controller.signal.aborted) return;
      const updated = { ...withPassport, marketplace: { key: reportKey(report), data } };
      keep(updated);
      setNotice(data.matches.length ? `Маркетплейс обновился. Подходящих исполнителей: ${data.matches.length}.` : data.reasons[0]);
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = errorMessage(error);
        setMatchError(message);
        setNotice(message);
      }
    } finally {
      if (!controller.signal.aborted) setMatching(false);
    }
  }

  async function buildPassport(snapshot: WizardSession, report: Report, signal: AbortSignal) {
    const key = reportKey(report);
    if (snapshot.passports?.some(item => item.key === key)) return snapshot;
    setPassportWaiting(true);
    setPassportError('');
    try {
      const data = await requestChatPassport({ input: report.input, project: report.project }, signal);
      if (signal.aborted) return snapshot;
      const updated = appendChatPassport(snapshot, report, data);
      keep(updated);
      return updated;
    } catch (error) {
      if (!signal.aborted) setPassportError(errorMessage(error));
      return snapshot;
    } finally {
      if (!signal.aborted) setPassportWaiting(false);
    }
  }

  function openPassport() {
    openTab('passports');
    if (!currentReport || busy || calculating || matching || passportWaiting) return;
    const controller = new AbortController();
    task.current = controller;
    void buildPassport(session, currentReport, controller.signal);
  }

  function toggleFavorite(id: string) {
    const ids = session.favoriteCandidates ?? [];
    keep({ ...session, favoriteCandidates: ids.includes(id) ? ids.filter(item => item !== id) : [id, ...ids].slice(0, 100) });
  }

  function selectCandidate(id: string) {
    if (currentKey) keep({ ...session,
      selectedCandidate: session.selectedCandidate?.key === currentKey && session.selectedCandidate.id === id ? undefined : { key: currentKey, id },
    });
  }

  function cancelDictation() {
    const current = speech.current;
    speech.current = null;
    current?.abort();
    setDictation('idle');
  }

  function dictate() {
    if (listening) {
      if (dictation === 'recording') {
        setDictation('processing');
        speech.current?.stop();
      }
      return;
    }
    const Recognition = recognizer(localSpeech);
    if (!Recognition) return setNotice('Голосовой ввод недоступен в этом браузере.');
    const recognition = new Recognition();
    const current = () => speech.current === recognition;
    speech.current = recognition;
    recognition.lang = 'ru-RU';
    recognition.pauseSeconds = 3;
    recognition.onstart = () => { if (current()) setDictation('recording'); };
    recognition.onlevel = (level, seconds) => {
      if (!current()) return;
      setDictation('recording');
      setMeter({ level, seconds });
    };
    recognition.onprocessing = () => { if (current()) setDictation('processing'); };
    recognition.onresult = event => {
      if (!current()) return;
      const phrase = event.results[0][0].transcript.trim();
      const combined = [text.trimEnd(), phrase].filter(Boolean).join(' ');
      if (!phrase) return setNotice(speechError('NO_SPEECH'));
      if (combined.length > 4000) return setNotice('Текст слишком длинный. Сократите сообщение и повторите диктовку.');
      setText(combined);
      setNotice('Проверьте текст и цифры перед отправкой.');
      field.current?.focus();
    };
    recognition.onend = () => {
      if (!current()) return;
      speech.current = null;
      setDictation('idle');
    };
    recognition.onerror = event => {
      if (!current()) return;
      setNotice(speechError(event.error));
      cancelDictation();
    };
    setDictation('starting');
    setMeter({ level: 0, seconds: 0 });
    setMenu(false);
    setNotice('');
    try { recognition.start(); }
    catch {
      cancelDictation();
      setNotice('Микрофон не запустился. Проверьте доступ и повторите попытку.');
    }
  }

  const initials = accountName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  return <main id="main" data-theme={theme} className="vector chat-workspace"
    data-sidebar-dragging={sidebar.dragging} style={{
      '--chat-sidebar-width': `${sidebar.width}px`,
      '--chat-sidebar-content-width': `${sidebar.contentWidth}px`,
    } as CSSProperties}
    onKeyDown={event => {
      if (event.key === 'Escape' && sidebar.mobileOpen) closePanel();
    }}>
    <header className="chat-topbar">
      {(!sidebar.visible || sidebar.mobile) && <div className="chat-header-brand">
        <button type="button" ref={panelToggle} className="chat-panel-toggle" aria-label="Панель чата"
          aria-expanded={sidebar.visible} aria-controls="chat-sidebar" onClick={sidebar.toggle}>
          <PanelLeft size={20} aria-hidden="true" />
        </button>
        <Brand />
      </div>}
      <ChatWorkspaceTabs tabs={tabs} active={tab} chatTitle={chatTitle} select={selectTab} close={closeTab} />
      <nav className="chat-header-actions" aria-label="Настройки чата">
        {(!sidebar.visible || sidebar.mobile) && <Link className="chat-mini-avatar" href="/entrepreneur" aria-label="Кабинет предпринимателя">{initials}</Link>}
        <button className="theme-toggle" aria-label={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'} onClick={switchTheme}>
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>
      </nav>
    </header>
    {sidebar.mobileOpen && <button className="chat-scrim" type="button" onClick={closePanel} aria-label="Закрыть панель" tabIndex={-1} />}
    <div className="chat-sidebar-frame" data-open={sidebar.mobileOpen} data-visible={sidebar.visible}>
      <div className="chat-sidebar-clip" inert={!sidebar.visible}>
      <aside className="chat-sidebar" id="chat-sidebar" aria-label="Панель чата">
        <div className="chat-sidebar-brand">
          <Brand />
          <button type="button" className="chat-panel-close" onClick={sidebar.mobile ? closePanel : sidebar.toggle}
            aria-label="Закрыть панель" title="Закрыть панель">
            {sidebar.mobile ? <X size={20} aria-hidden /> : <PanelLeft size={18} aria-hidden />}
          </button>
        </div>
        <div className="chat-sidebar-scroll">
        <button type="button" className="chat-new-thread" onClick={onNewChat}><Plus size={18} aria-hidden="true" /> Новый чат</button>
        <nav className="chat-project-links" aria-label="Проект">
          <button type="button" aria-controls={tabs.includes('marketplace') ? 'workspace-panel-marketplace' : undefined}
            aria-pressed={tab === 'marketplace'} onClick={() => openTab('marketplace')}>
            <Store size={17} aria-hidden="true" /> <span className="chat-project-label">Маркетплейс</span>
            <span className="chat-project-count">{market?.matches.length ?? 0}</span>
          </button>
          <button type="button" aria-controls={tabs.includes('passports') ? 'workspace-panel-passports' : undefined}
            aria-pressed={tab === 'passports'} onClick={openPassport}>
            <FileText size={17} aria-hidden="true" /> <span className="chat-project-label">Паспорта проектов</span>
            <span className="chat-project-count">{passports.length}</span>
          </button>
        </nav>
        {historyPanel(() => openTab('chat'))}
        </div>
        <Link className="chat-account" href="/entrepreneur">
          <span className="chat-mini-avatar">{initials}</span>
          <span><strong>{accountName}</strong><small>Кабинет предпринимателя</small></span>
          <ArrowUpRight size={17} aria-hidden />
        </Link>
      </aside>
      </div>
      <div className="chat-sidebar-resize" role="separator" aria-label="Ширина панели чата"
        aria-controls="chat-sidebar" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={464}
        aria-valuenow={Math.round(sidebar.width)} aria-valuetext={sidebar.width ? `${Math.round(sidebar.width)} пикселей` : 'Панель скрыта'}
        tabIndex={0} {...sidebar.resize} />
    </div>
    <div className="chat-workspace-main" data-tab={tab}>
    <div className="chat-main" id="workspace-panel-chat" role="tabpanel"
      aria-labelledby="workspace-tab-chat" hidden={tab !== 'chat'}>
    <div className={active ? 'chat-body active' : 'chat-body'}>
    <section className="conversation" data-phase={voice.phase}>
      {!active ? <div className="welcome">
        <ChatVortex />
        {session.companyName && <Link href="/entrepreneur" className="company-chip">{session.companyName}</Link>}
        <h1>Что хотите улучшить?</h1>
        <p>{promptFor(session)}</p>
      </div> : <div ref={thread} className="thread" aria-label="Переписка" role="region"
        onScroll={event => {
          const el = event.currentTarget;
          setAwayFromEnd(el.scrollHeight - el.scrollTop - el.clientHeight > 120);
        }}>
        <div className="thread-content">
          <div className="messages" role="log" aria-label="Сообщения">
            {session.messages.map((message, index) => <ChatLine key={index} message={message} opening={index === 0 && session.messages.length < 100}
              report={message.role === 'assistant' && session.messages[index - 1]?.content === 'Подтверждаю расчёт'} />)}
            {waiting && <div className="chat-line assistant thinking" role="status"><BrandMark />
              {busy ? 'Изучаю задачу' : passportWaiting ? 'Составляю паспорт' : matching ? 'Подбираю исполнителей' : 'Считаю эффект'}
              <span aria-hidden="true"><i /><i /><i /></span>
            </div>}
          </div>
          {ready && !busy && <ReviewFacts session={session} keep={keep} />}
        {active && !busy && !calculating && !matching && !passportWaiting && !listening && <div className="answers" data-report={!!session.report && !projectQuestion} data-goals={asksGoal(session) && !!goalChoices.length}>
          {canEstimate && !indirect && !session.discovery && <button className="answer-help" onClick={() => void send(helpLabel)}>{helpLabel}</button>}
          {asksGoal(session) && goalChoices.map(choice => <button className="goal-choice" key={choice} onClick={() => void send(choice)}>
            {choice}<ArrowUpRight size={16} aria-hidden />
          </button>)}
          {(asksGoal(session) || session.discovery) && <button className="answer-skip" onClick={() => void send(asksGoal(session) ? skip : 'Перейдём к цифрам')}>
            Перейти к цифрам <ArrowRight size={15} aria-hidden />
          </button>}
          {!asksGoal(session) && !session.discovery && question.choices.map(choice => <button key={choice} onClick={() => {
            if (projectQuestion?.key === 'target' && choice !== projectQuestion.suggestion && choice !== projectQuestion.threshold) {
              setText(choice + ' ');
              field.current?.focus();
            } else void send(choice);
          }}>{choice}</button>)}
          {ready && <button onClick={() => {
            const draft = { ...session.draft, readiness: EMPTY_DRAFT.readiness };
            advance({ ...session, draft, skipped: [] });
          }}>Уточнить готовность</button>}
          {ready && <button onClick={() => {
            const next = { ...session, lossDraft: {} };
            record(next, lossStep(next)!.question);
          }}>{session.effects?.length ? 'Изменить показатель' : 'Учесть потери или рост продаж'}</button>}
          {ready && !!session.effects?.length && <button onClick={() => advance({ ...session, effects: undefined })}>Убрать показатель</button>}
          {ready && <button className="primary-answer" onClick={calculate}>Подтвердить и рассчитать</button>}
          {session.report && !projectQuestion && <>
            {!showComparison && <a href="/entrepreneur?save=1" className="primary-answer">
              {session.simulation ? 'Сохранить исходный расчёт' : 'Сохранить в компании'}
            </a>}
            <button onClick={() => void send('Почему вы рекомендуете этот вариант?')}>Почему так?</button>
            {canMatch && <button onClick={market ? () => openTab('marketplace') : matchProject}>{market ? 'Показать исполнителей' : 'Принять и подобрать исполнителей'}</button>}
            <button onClick={openPassport}>Открыть паспорт</button>
          </>}
          {projectQuestion && <button onClick={() => record({ ...session, collectingProject: false }, 'Вернёмся к расчёту.')}>К расчёту</button>}
          {retry && <button onClick={() => askModel(retry.previous, retry.content)}>Повторить запрос к ИИ</button>}
        </div>}
        <div ref={comparison} className="chat-inline-comparison" data-open={showComparison}>
          <button type="button" className="comparison-toggle" aria-expanded={showComparison}
            aria-controls="comparison-content" onClick={() => setShowComparison(!showComparison)}>
            <ChartNoAxesColumn size={18} aria-hidden />
            {session.report ? 'Сравнение вариантов' : 'Показатели'}
            {!session.report && <>
              <span className="progress-segments" aria-hidden>{factFields.map(({ key }, i) => <i key={key} data-filled={i < collected} />)}</span>
              <span className="fact-count">{collected} из {factFields.length}</span>
            </>}
            <ChevronDown size={16} aria-hidden />
          </button>
          <div id="comparison-content" hidden={!showComparison}>
            {showComparison && <ChatMetrics session={session} edit={edit} pending={waiting || listening}
              calculate={ready ? calculate : undefined} simulate={simulate} />}
          </div>
        </div>
        </div>
      </div>}
      <div className="chat-dock">
      {active && awayFromEnd && <button type="button" className="scroll-latest" aria-label="К последнему сообщению"
        onClick={() => { if (thread.current) thread.current.scrollTop = thread.current.scrollHeight; }}><ArrowDown size={18} /></button>}
      {notice && <p role="status" className="chat-notice">{notice}
        <button type="button" aria-label="Скрыть уведомление" onClick={() => setNotice('')}><X size={16} /></button>
      </p>}
      {voice.active && <div className="voice-bar">
        {active && <ChatVortex />}
        <span role="status">{voice.phase === 'error' ? 'Пауза' : voice.phase === 'processing' ? 'Распознаю…' : busy || calculating ? 'Думаю…' : voice.phase === 'speaking' ? 'Отвечаю' : voice.phase === 'hearing' ? 'Слышу вас' : 'Слушаю'}</span>
        {voice.phase === 'error' && <button onClick={voice.start}>Повторить</button>}
        <label title="В наушниках можно перебивать голосом без эха">
          <input type="checkbox" checked={voice.handsFree} onChange={event => voice.setHandsFree(event.target.checked)} /> В наушниках
        </label>
        {voice.phase === 'speaking' && <button onClick={voice.interrupt}>Перебить</button>}
        <button onClick={voice.stop}>Завершить</button>
      </div>}
      <div className="composer">
        {listening && <div className="dictation">
          <span role="status">{dictation === 'starting' ? 'Подключаю микрофон…' :
            dictation === 'processing' ? 'Распознаю речь…' : 'Идёт запись'}</span>
          {dictation === 'recording' && localSpeech && <>
            <meter min={0} max={1} value={meter.level} aria-label="Громкость микрофона"/>
            <span>{meter.seconds} / 40 с</span>
          </>}
          {dictation === 'recording' && <button onClick={dictate}>Готово</button>}
          <button onClick={cancelDictation}>Отменить</button>
        </div>}
        <textarea readOnly={listening} ref={field} aria-label="Сообщение" placeholder={active ? 'Напишите ответ или задайте вопрос' : 'Опишите задачу своими словами'}
          rows={1} maxLength={4000} value={text} disabled={busy || calculating || matching || passportWaiting}
          onChange={event => { voice.stop(); setText(event.target.value); }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }} />
        <div className="tools">
          <div className="example-menu" ref={exampleMenu}>
          <button className="examples" ref={exampleButton} disabled={waiting || listening} aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <Lightbulb size={17} /> Примеры <ChevronDown size={14} />
          </button>
          {menu && <div className="suggestions">
            {examples.map(({ icon: Icon, name, text: prompt }) => <button key={name} onClick={() => {
              setText(prompt); setMenu(false); field.current?.focus();
            }}><Icon size={17} />{name}</button>)}
          </div>}
          </div>
          <input type="file" hidden ref={file} accept=".txt,.md,.csv" onChange={async event => {
            const item = event.target.files?.[0];
            event.target.value = '';
            if (!item) return;
            if (!/\.(txt|md|csv)$/i.test(item.name) || item.size > 16000) return setNotice('Выберите небольшой TXT, MD или CSV.');
            const combined = [text, await item.text()].filter(Boolean).join('\n');
            if (combined.length > 4000) return setNotice('Вместе с файлом сообщение превышает 4 000 символов.');
            setText(combined); setNotice('Текст файла добавлен. Проверьте его перед отправкой.');
          }} />
          <button aria-label="Добавить текст из файла" title="Добавить текст из файла TXT, MD или CSV" disabled={waiting || listening} onClick={() => file.current?.click()}><Paperclip size={20} /></button>
          <button aria-label={listening ? 'Завершить диктовку' : 'Голосовой ввод'} aria-pressed={listening}
            title={listening ? 'Завершить диктовку' : 'Голосовой ввод'} disabled={voice.active || waiting || (listening && dictation !== 'recording')} onClick={dictate}>
            {listening ? <Square size={16}/> : <Mic size={20}/>}</button>
          {!voice.active && <button aria-label="Начать разговор" title={localSpeech ? 'Начать разговор · Whisper на этом Mac' : 'Начать разговор · распознавание средствами браузера'}
            disabled={waiting || listening} onClick={voice.start}><AudioLines size={21}/></button>}
          <button className="send" disabled={calculating || matching || passportWaiting || listening} aria-label={busy ? 'Остановить' : 'Отправить'} onClick={() => {
            if (busy) {
              voice.stop();
              task.current?.abort();
              setBusy(false);
              setText(session.messages.at(-1)?.content ?? '');
              setSession({ ...session, messages: session.messages.slice(0, -1) });
            }
            else if (text.trim()) void send();
            else field.current?.focus();
          }}>{busy ? <Square size={16} /> : <ArrowUp size={23} />}</button>
        </div>
      </div>
      </div>
    </section>
    </div>
    </div>
    {tabs.includes('marketplace') && <section className="chat-project-pane" id="workspace-panel-marketplace" role="tabpanel"
      aria-labelledby="workspace-tab-marketplace" hidden={tab !== 'marketplace'} tabIndex={0}>
      <div className="chat-project-body">
        <h2 className="chat-project-heading">Маркетплейс</h2>
        <ChatMarketplace onBackToChat={() => openTab('chat')} result={market} favorites={session.favoriteCandidates ?? []}
          selected={session.selectedCandidate?.key === currentKey ? session.selectedCandidate?.id : undefined}
          favorite={toggleFavorite} choose={selectCandidate} waiting={matching || calculating || passportWaiting}
          error={matchError} start={matchProject} eligible={canMatch} calculated={!!currentReport} />
      </div>
    </section>}
    {tabs.includes('passports') && <section className="chat-project-pane" id="workspace-panel-passports" role="tabpanel"
      aria-labelledby="workspace-tab-passports" hidden={tab !== 'passports'} tabIndex={0}>
      <div className="chat-project-body">
        <h2 className="chat-project-heading">Паспорта проектов</h2>
        <ChatPassportArchive onBackToChat={() => openTab('chat')} passports={passports} activeChatId={activeChatId} waiting={passportWaiting}
          error={passportError} regenerate={currentKey && !session.passports?.some(item => item.key === currentKey) ? openPassport : undefined} />
      </div>
    </section>}
    </div>
    <footer hidden={tab !== 'chat'}><Box size={13} /> AI Rasa Core <span>·</span> {session.mode && session.mode !== 'llm' ? 'Пошаговый режим без ИИ' : provider}</footer>
  </main>;
}
