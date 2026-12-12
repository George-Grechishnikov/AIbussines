'use client';

import { Brand, BrandMark } from './brand';
import { useWorkspaceTheme } from './use-workspace-theme';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, AudioLines, Box, ChevronDown, FileText, Moon, Sun, Mic, Paperclip, Plus, ScanLine, Sparkles, Square, X } from 'lucide-react';
import { apiClient } from '@/shared/api-client';
import { EMPTY_DRAFT, type ChatMessage } from '@/shared/contracts';
import { defaultAssumptions, persistSession, type WizardSession } from '@/lib/client/diagnostic';

const examples = [
  { icon: AudioLines, name: 'Обработка заявок', text: 'У нас сеть стоматологий. Администраторы пропускают входящие заявки. Как сократить потери?' },
  { icon: FileText, name: 'Документооборот', text: 'Бухгалтеры вручную проверяют 800 счетов в месяц. На каждый уходит 12 минут. Что можно автоматизировать?' },
  { icon: ScanLine, name: 'Контроль качества', text: 'На ферме нужно обнаруживать 95% дефектов яблок. Нужна студия с опытом в сельском хозяйстве.' },
];
const initial: WizardSession = {
  draft: EMPTY_DRAFT, messages: [], assumptions: defaultAssumptions, missing: [], mode: null,
  report: null, simulation: null, demo: false, projectEnabled: false, projectDraft: {},
};

type Speech = {
  lang: string;
  start(): void;
  abort(): void;
  onresult(event: { results: { transcript: string }[][] }): void;
  onerror(): void;
  onend(): void;
};

export function VectorChat() {
  const { theme, switchTheme } = useWorkspaceTheme();
  const router = useRouter();
  const [session, setSession] = useState(initial);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [menu, setMenu] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const task = useRef<AbortController | null>(null);
  const speech = useRef<Speech | null>(null);
  const active = session.messages.length > 0;

  useEffect(() => () => {
    task.current?.abort();
    speech.current?.abort();
  }, []);
  useEffect(() => {
    if (active) end.current?.scrollIntoView({ block: 'nearest' });
  }, [active, session.messages, busy]);

  function reset() {
    task.current?.abort();
    speech.current?.abort();
    setSession(initial);
    setBusy(false);
    setMenu(false);
    setText('');
    setNotice('');
    field.current?.focus();
  }

  async function send() {
    const content = text.trim();
    if (!content || busy) return;
    const controller = new AbortController();
    task.current = controller;
    const messages: ChatMessage[] = [...session.messages, { role: 'user' as const, content }].slice(-99);
    setSession({ ...session, messages });
    setBusy(true);
    setText('');
    setNotice('');
    setMenu(false);
    try {
      const response = await apiClient.chat({
        messages: messages.slice(-12), draft: session.draft, projectDraft: session.projectDraft,
      }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setSession({
        ...session, draft: response.draft, mode: response.mode, missing: response.missing,
        projectDraft: response.projectDraft ?? session.projectDraft, projectEnabled: Boolean(response.project),
        messages: [...messages, { role: 'assistant', content: response.reply }],
      });
    } catch {
      if (controller.signal.aborted) return;
      setText(content);
      setSession(session);
      setNotice('Не удалось получить ответ. Повторите отправку.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function dictate() {
    if (listening) return speech.current?.abort();
    const browser = window as Window & { webkitSpeechRecognition?: new () => Speech; SpeechRecognition?: new () => Speech };
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) return setNotice('Голосовой ввод недоступен в этом браузере.');
    const recognition = new Recognition();
    speech.current = recognition;
    recognition.lang = 'ru-RU';
    recognition.onresult = event => setText(value => (value + ' ' + event.results[0][0].transcript).trim().slice(0, 4000));
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setNotice('Голосовой ввод прерван. Проверьте доступ к микрофону.');
    setListening(true);
    setNotice('');
    recognition.start();
  }

  return <main id="main" data-theme={theme} className={active ? 'vector chatting' : 'vector'}>
    <header>
      <Brand />
      <nav>
        <Link href="/diagnostic?demo=1">Демо-отчёт <ArrowUpRight size={16} /></Link>
        <button className="theme-toggle" aria-label={theme === 'light' ? 'Тёмная тема' : 'Светлая тема'} onClick={switchTheme}>
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>
        <button className="new-chat" onClick={reset} aria-label="Новый чат"><Plus size={17} /><span>Новый чат</span></button>
      </nav>
    </header>
    <section className="conversation">
      {!active ? <div className="welcome">
        <div className="orbit" aria-hidden="true">
          {Array.from({ length: 32 }, (_, i) => (
            <i key={i} style={{ animationDelay: `-${i * 0.25}s` }} />
          ))}
        </div>
        <h1>Что хотите улучшить?</h1>
        <p>Опишите свой бизнес, и я помогу оценить пользу автоматизации</p>
      </div> : <div className="thread" aria-live="polite">
        {session.messages.map((message, index) => <div className={message.role} key={index}>
          {message.role === 'assistant' && <BrandMark />}<span>{message.content}</span>
        </div>)}
        {busy && <div className="assistant"><BrandMark />Изучаю задачу…</div>}
        <div ref={end} />
      </div>}
      {active && !busy && <div className="continue">
        <span>{session.mode === 'guided' ? 'Режим анкеты' : 'Карточка процесса'}</span>
        <button onClick={() => { persistSession(session); router.push('/diagnostic?review=1'); }}>Проверить данные <ArrowUpRight size={16} /></button>
      </div>}
      <div className="composer">
        <textarea ref={field} aria-label="Сообщение" placeholder={active ? 'Ваш ответ…' : 'Расскажите, на что уходит много времени…'}
          rows={3} maxLength={4000} value={text} disabled={busy}
          onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }} />
        <div className="tools">
          <button className="examples" disabled={busy} aria-expanded={menu} onClick={() => setMenu(!menu)}>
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
          <button aria-label="Добавить текст из файла" title="TXT, MD, CSV" disabled={busy} onClick={() => file.current?.click()}><Paperclip size={20} /></button>
          <button aria-label="Голосовой ввод" aria-pressed={listening} disabled={busy} onClick={dictate}><Mic size={20} /></button>
          <button className="send" aria-label={busy ? 'Остановить' : 'Отправить'} onClick={() => {
            if (busy) {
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
      {!active && <div className="quick">{examples.map(({ icon: Icon, name, text: prompt }) =>
        <button key={name} onClick={() => { setText(prompt); field.current?.focus(); }}><Icon size={16} />{name}</button>)}</div>}
    </section>
    <footer><Box size={15} /> AI Vector Core <span>·</span> {session.mode === 'guided' ? 'Анкета' : 'GigaChat'}</footer>
  </main>;
}
