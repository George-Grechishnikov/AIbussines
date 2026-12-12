'use client';

import { recognizer, useConversation, type Speech } from './use-conversation';
import { speechError } from '@/lib/client/local-speech';
import { followUp } from '@/lib/client/dialogue';
import { ChatVortex } from './chat-vortex';
import { Brand, BrandMark } from './brand';
import { useWorkspaceTheme } from './use-workspace-theme';
import Link from 'next/link';
import { ChatMetrics } from './chat-metrics';
import { ProjectPassport } from './project-passport';
import { consult, missingCompany, startChoices } from '@/lib/client/consultation';
import { chatIntent, assistantText, introductionReply, reviewReady, asksGoal, fromDescription, history, intro, invitation, localReply, promptFor, skip } from '@/lib/client/brief';
import { nextStep, reviewText } from '@/lib/client/interview';
import { projectStep } from '@/lib/client/project-interview';
import { inputSchema, projectProfileSchema } from '@/lib/client/schemas';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, AudioLines, Box, ChevronDown, FileText, Moon, Sun, Mic, Paperclip, Plus, ScanLine, Sparkles, Square, X } from 'lucide-react';
import { errorMessage, requestAnalysis, requestChat, requestPassport } from '@/lib/client/api';
import { EMPTY_DRAFT, type ChatMessage, type PassportResponse } from '@/shared/contracts';
import { defaultAssumptions, recommendationTitles, rubles, persistSession, restoreSession, type WizardSession } from '@/lib/client/diagnostic';

const examples = [
  { icon: AudioLines, name: 'Обработка заявок', text: 'У нас сеть стоматологий. Администраторы пропускают входящие заявки. Как сократить потери?' },
  { icon: FileText, name: 'Документооборот', text: 'Бухгалтеры вручную проверяют 800 счетов в месяц. На каждый уходит 12 минут. Что можно автоматизировать?' },
  { icon: ScanLine, name: 'Контроль качества', text: 'На ферме нужно обнаруживать 95% дефектов яблок. Нужна студия с опытом в сельском хозяйстве.' },
];
const initial: WizardSession = {
  draft: EMPTY_DRAFT, messages: [], assumptions: defaultAssumptions, missing: [], mode: null,
  report: null, simulation: null, demo: false, projectEnabled: false, projectDraft: {},
};

export function VectorChat({ provider, localSpeech = false, neuralVoice = false }: { provider: string; localSpeech?: boolean; neuralVoice?: boolean }) {
  const { theme, switchTheme } = useWorkspaceTheme();
  const [showMetrics, setShowMetrics] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [passport, setPassport] = useState<PassportResponse | null>(null);
  const [session, setSession] = useState(initial);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [dictation, setDictation] = useState<'idle' | 'starting' | 'recording' | 'processing'>('idle');
  const listening = dictation !== 'idle';
  const [meter, setMeter] = useState({ level: 0, seconds: 0 });
  const [menu, setMenu] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const task = useRef<AbortController | null>(null);
  const speech = useRef<Speech | null>(null);
  const voice = useConversation(send, setNotice, busy || calculating, localSpeech, neuralVoice);
  const active = session.messages.some(message => message.role === 'user') || !!session.draft.process;
  const step = nextStep(session);
  const projectQuestion = session.collectingProject ? projectStep(session.projectDraft) : undefined;
  const question = projectQuestion ?? step;
  const ready = reviewReady(session) && !session.report;
  const [retry, setRetry] = useState<{ previous: WizardSession; content: string } | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const saved = restoreSession();
      if (saved && !saved.demo && (saved.messages.length || saved.companyId || saved.draft.process)) {
        setSession(saved.draft.process && !saved.messages.length ? { ...saved, messages: [ ...history(saved), { role: 'assistant', content: promptFor(saved) } ] } : saved);
        setShowMetrics(!!saved.report || matchMedia("(min-width:981px)").matches);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => () => {
    task.current?.abort();
    speech.current?.abort();
  }, []);
  useEffect(() => {
    if (active && !showMetrics) end.current?.scrollIntoView({ block: 'nearest' });
    else if (active && end.current?.parentElement) {
      const thread = end.current.parentElement;
      thread.scrollTop = thread.scrollHeight;
    }
  }, [active, session.messages, busy, showMetrics, passport]);

  function reset() {
    voice.stop();
    task.current?.abort();
    cancelDictation();
    persistSession(initial);
    setSession(initial);
    setCalculating(false);
    setShowMetrics(false);
    setPassport(null);
    setRetry(null);
    setBusy(false);
    setMenu(false);
    setText('');
    setNotice('');
    field.current?.focus();
  }

  function record(next: WizardSession, question: string) {
    setRetry(null);
    const messages: ChatMessage[] = [...next.messages, { role: 'assistant' as const, content: question }].slice(-100);
    const updated = { ...next, messages };
    const review = reviewReady(next) && !next.report;
    voice.reply(review ? question + ' ' + reviewText(next.draft) + '. Для расчёта скажите «Подтверждаю расчёт».' : question);
    setSession(updated);
    persistSession(updated);
    setNotice('');
  }

  function edit(changes: Partial<WizardSession>) {
    setRetry(null);
    const next = { ...session, ...changes, report: null, simulation: null, collectingProject: false };
    if (nextStep(next).question !== step.question || session.report) advance(next);
    else {
      setSession(next);
      persistSession(next);
    }
    setPassport(null);
  }

  function advance(next: WizardSession) {
    record(next, promptFor(next));
  }

  async function interview(next: WizardSession, signal: AbortSignal) {
    const { reply, discovery } = await followUp(next, signal);
    if (!signal.aborted) record({ ...next, discovery }, reply);
  }

  async function send(answer = text) {
    const content = answer.trim();
    if (!content || listening || busy || calculating) return;
    if (ready && /^подтверждаю расч[её]т[.!]?$/i.test(content)) return calculate();
    if (!active && matchMedia('(min-width:981px)').matches) setShowMetrics(true);
    const messages: ChatMessage[] = [...history(session), { role: 'user' as const, content }].slice(-99);
    const pending = { ...session, messages };
    setRetry(null);
    setNotice('');
    setMenu(false);
    if (projectQuestion) {
      const profile = projectQuestion.answer(content);
      if (profile) {
        const next = projectStep(profile);
        setText('');
        record({ ...pending, projectDraft: profile, collectingProject: !!next, projectEnabled: !next,
          report: session.report && !next ? { ...session.report, project: projectProfileSchema.parse(profile) } : session.report },
          next?.question ?? 'Требования собраны. Откройте паспорт для сравнения исполнителей из демо-каталога.');
        return;
      }
    }
    const intent = projectQuestion ? undefined : chatIntent(session, content);
    if (intent) {
      const controller = new AbortController();
      task.current = controller;
      setText('');
      setBusy(true);
      setSession(pending);
      try {
        const answer = await consult(session, content, intent, controller.signal);
        if (!controller.signal.aborted) {
          const updated: WizardSession = {
            ...pending, mode: answer ? 'llm' : 'offline',
            ...(intent === 'answer' ? {} : { introduction: intent, skipObjective: intent === 'skip' }),
          };
          record(updated, assistantText(updated, answer, intent === 'answer'));
        }
      } finally { if (!controller.signal.aborted) setBusy(false); }
      return;
    }
    const direct = localReply(session, content);
    const explanation = /зачем|почему|для чего|как (узнать|посчитать|оценить)/i.test(content);
    const localQuestion = !session.report && step.kind === 'number' && session.mode === 'llm'
      && provider.startsWith('Ollama') && (explanation || content === 'Перейдём к цифрам');
    if (!projectQuestion && (direct || localQuestion)) {
      setText('');
      const next = { ...pending, ...direct, discovery: false };
      if (!direct && session.mode === 'llm' && provider.startsWith('Ollama')) {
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
        messages: messages.slice(-12), draft: previous.draft, projectDraft: previous.projectDraft,
      }, controller.signal);
      if (controller.signal.aborted) return;
      if (response.mode === 'guided') {
        fallback(previous, pending, content, 'guided');
        return;
      }
      const parsed = projectQuestion ? { draft: response.draft } : fromDescription(previous, content, response.draft);
      const changed = JSON.stringify(parsed.draft) !== JSON.stringify(previous.draft);
      const projectDraft = response.projectDraft ?? previous.projectDraft;
      const next = {
        ...pending, ...parsed, mode: response.mode, missing: response.missing, projectDraft,
        projectEnabled: Boolean(response.project), simulation: changed ? null : previous.simulation, report: changed ? null : previous.report,
      };
      if (projectQuestion && !changed) {
        const remaining = projectStep(projectDraft);
        record({ ...next, collectingProject: !!remaining,
          report: next.report ? { ...next.report, project: response.project } : null },
          remaining?.question ?? 'Требования собраны. Откройте паспорт проекта.');
      } else {
        const updated = { ...next, collectingProject: false, discovery: false };
        if (next.report) record(updated, next.report.result.reasons.join('\n'));
        else if (!previous.draft.process) record(updated, introductionReply(updated, response.reply));
        else advance(updated);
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
    const parsed = inputSchema.safeParse({ ...session.draft, ...session.assumptions });
    if (!parsed.success || busy || calculating || !ready) return;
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
      const selected = result.variants.find(v => v.strategy === result.recommendation);
      const value = selected && selected.strategy !== 'baseline'
        ? 'Чистый эффект за первый год — ' + rubles.format(selected.base.netYear) + '.' : '';
      record({ ...session, report, simulation: null, messages: [...session.messages, { role: 'user', content: 'Подтверждаю расчёт' }] },
        [recommendationTitles[result.recommendation], value, result.reasons[0]].filter(Boolean).join('\n'));
      if (!voice.active || matchMedia('(min-width:981px)').matches) setShowMetrics(true);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setCalculating(false);
    }
  }

  function matchProject() {
    if (session.report?.project) return void openPassport();
    const next = projectStep(session.projectDraft);
    if (next) record({ ...session, collectingProject: true }, next.question);
    else void openPassport();
    if (matchMedia('(max-width:980px)').matches) setShowMetrics(false);
  }

  async function openPassport() {
    voice.stop();
    if (!session.report) return;
    if (missingCompany(session)) { advance(session); return; }
    const controller = new AbortController();
    task.current = controller;
    setCalculating(true);
    try {
      const { input, project } = session.simulation ?? session.report;
      const data = await requestPassport({ input, project }, controller.signal);
      if (!controller.signal.aborted) setPassport(data);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setCalculating(false);
    }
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

  return <main id="main" data-theme={theme} className={active ? 'vector chatting' : 'vector'}>
    <header>
      <Brand />
      <nav>
        <Link href="/entrepreneur">Кабинет</Link>
        <Link className="demo-link" href="/diagnostic?demo=1">Демо-отчёт <ArrowUpRight size={16} /></Link>
        <button className="theme-toggle" aria-label={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'} onClick={switchTheme}>
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>
        <button className="new-chat" onClick={reset} aria-label="Новый чат"><Plus size={17} /><span>Новый чат</span></button>
      </nav>
    </header>
    {passport ? <section className="chat-passport">
      <a className="button button-primary print-hidden" href="/entrepreneur?save=1">Сохранить в компании</a>
      <ProjectPassport session={session} report={session.simulation ?? session.report} data={passport} error={null} pending={false} retry={openPassport} back={() => setPassport(null)}/>
    </section> : <div className={active ? 'chat-body active' : 'chat-body'} data-panel={showMetrics}>
    <section className="conversation" data-phase={voice.phase}>
      {!active ? <div className="welcome">
        <ChatVortex />
        {session.companyName && <Link href="/entrepreneur" className="company-chip">{session.companyName}</Link>}
        <h1>{intro}</h1>
        <p role="status">{invitation}</p>
        <div className="intro-actions">{startChoices.map((choice, index) =>
          <button key={choice} type="button" className={index ? 'button button-outline' : 'button button-primary'}
            onClick={() => void send(choice)} disabled={listening || busy}>{choice}</button>)}</div>
      </div> : <div className="thread" aria-live="polite">
        {session.messages.map((message, index) => <div className={message.role} key={index}>
          {message.role === 'assistant' && <BrandMark />}<span>{message.content}</span>
        </div>)}
        {busy && <div className="assistant"><BrandMark />Изучаю задачу…</div>}
        {ready && !busy && <div className="review-facts">
          <strong>Исходные данные</strong>{session.companyName && session.companyName + '\n'}{reviewText(session.draft)}
          <small>Прогнозные ставки взяты из демо-кейса. Проверьте их в показателях.</small>
        </div>}
        {active && !busy && !calculating && !listening && <div className="answers">
          {session.discovery && <button onClick={() => void send('Перейдём к цифрам')}>Перейти к цифрам</button>}
          {asksGoal(session) && <button onClick={() => void send(skip)}>{skip}</button>}
          {!asksGoal(session) && !session.discovery && question.choices.map(choice => <button key={choice} onClick={() => {
            if (projectQuestion?.key === 'target') {
              setText(choice + ' ');
              field.current?.focus();
            } else void send(choice);
          }}>{choice}</button>)}
          {ready && <button onClick={() => {
            const draft = { ...session.draft, readiness: EMPTY_DRAFT.readiness };
            advance({ ...session, draft, skipped: [] });
          }}>Уточнить готовность</button>}
          {ready && <button className="primary-answer" onClick={calculate}>Подтвердить и рассчитать</button>}
          {session.report && !projectQuestion && <>
            <a href="/entrepreneur?save=1" className="button button-primary">Сохранить в компании</a>
            {!showMetrics && <button onClick={() => { voice.stop(); setShowMetrics(true); }}>Сравнить варианты</button>}
            <button onClick={() => void send('Почему вы рекомендуете этот вариант?')}>Почему так?</button>
            <button onClick={matchProject}>Подобрать исполнителя</button>
            <button onClick={openPassport}>Открыть паспорт</button>
          </>}
          {projectQuestion && <button onClick={() => record({ ...session, collectingProject: false }, 'Вернёмся к расчёту.')}>К расчёту</button>}
          {retry && <button onClick={() => askModel(retry.previous, retry.content)}>Повторить запрос к ИИ</button>}
        </div>}
        <div ref={end} />
      </div>}
      {active && !busy && !listening && <div className="continue">
        <a href={session.report ? '/diagnostic' : '/diagnostic?review=1'}>{session.report ? 'Сравнение' : 'Все данные'} ↗</a>
        <button onClick={() => { if (matchMedia("(max-width:980px)").matches) voice.stop(); setShowMetrics(!showMetrics); }}>{showMetrics ? 'Скрыть показатели' : 'Показатели'} <ArrowUpRight size={16} /></button>
      </div>}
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
        <textarea readOnly={listening} ref={field} aria-label="Сообщение" placeholder={active ? 'Ваш ответ…' : 'Расскажите, на что уходит много времени…'}
          rows={3} maxLength={4000} value={text} disabled={busy || calculating}
          onChange={event => { voice.stop(); setText(event.target.value); }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }} />
        <div className="tools">
          <button className="examples" disabled={busy || calculating || listening} aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <Sparkles size={16} /> Примеры <ChevronDown size={14} />
          </button>
          {menu && <div className="suggestions">
            {examples.map(({ icon: Icon, name, text: prompt }) => <button key={name} onClick={() => {
              setText(prompt); setMenu(false); field.current?.focus();
            }}><Icon size={17} />{name}</button>)}
            <button onClick={() => setMenu(false)}><X size={16} />Закрыть</button>
          </div>}
          <input type="file" hidden ref={file} accept=".txt,.md,.csv" onChange={async event => {
            const item = event.target.files?.[0];
            event.target.value = '';
            if (!item) return;
            if (!/\.(txt|md|csv)$/i.test(item.name) || item.size > 16000) return setNotice('Выберите небольшой TXT, MD или CSV.');
            const combined = [text, await item.text()].filter(Boolean).join('\n');
            if (combined.length > 4000) return setNotice('Вместе с файлом сообщение превышает 4 000 символов.');
            setText(combined); setNotice('Текст файла добавлен. Проверьте его перед отправкой.');
          }} />
          <button aria-label="Добавить текст из файла" title="TXT, MD, CSV" disabled={busy || calculating || listening} onClick={() => file.current?.click()}><Paperclip size={20} /></button>
          <button aria-label={listening ? 'Завершить диктовку' : 'Голосовой ввод'} aria-pressed={listening}
            disabled={voice.active || busy || calculating || (listening && dictation !== 'recording')} onClick={dictate}>
            {listening ? <Square size={16}/> : <Mic size={20}/>}</button>
          {!voice.active && <button aria-label="Начать разговор" title={localSpeech ? 'Начать разговор · Whisper на этом Mac' : 'Начать разговор · распознавание средствами браузера'}
            disabled={busy || calculating || listening} onClick={voice.start}><AudioLines size={21}/></button>}
          <button className="send" disabled={calculating || listening} aria-label={busy ? 'Остановить' : 'Отправить'} onClick={() => {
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
      {notice && <p role="status" className="chat-notice">{notice}</p>}
      {!active && !listening && <div className="quick">{examples.map(({ icon: Icon, name, text: prompt }) =>
        <button key={name} onClick={() => { setText(prompt); field.current?.focus(); }}><Icon size={16} />{name}</button>)}</div>}
    </section>
    {active && showMetrics && <ChatMetrics session={session} edit={edit} close={() => setShowMetrics(false)}
      matchProject={matchProject} pending={busy || calculating || listening} calculate={ready ? calculate : undefined}/>}
    </div>}
    <footer><Box size={15} /> AI Vector Core <span>·</span> {session.mode && session.mode !== 'llm' ? 'Пошаговый режим без ИИ' : provider}</footer>
  </main>;
}
