import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ChevronDown } from 'lucide-react';
import type { ChatMessage } from '@/shared/contracts';
import { factFields, readinessFields, type WizardSession } from '@/lib/client/diagnostic';
import { lossReview } from '@/lib/client/loss-interview';
import { sourceLabels } from '@/shared/fact-sources';
import { BrandMark } from './brand';

function CopyMessage({ content }: { content: string }) {
  const [status, setStatus] = useState('');
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timeout.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setStatus('Скопировано');
    } catch { setStatus('Выделите текст вручную'); }
    clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setStatus(''), 1800);
  }
  return <button className="copy-message" type="button" aria-label="Скопировать сообщение" title="Скопировать сообщение"
    onClick={copy} data-status={!!status}>
    {status === 'Скопировано' ? <Check size={15} /> : <Copy size={15} />}
    <span role="status">{status}</span>
  </button>;
}

export function ChatLine({ message, opening, report }: {
  message: ChatMessage;
  opening: boolean;
  report: boolean;
}) {
  const { content, role } = message;
  if (opening && role === 'assistant' && content.length <= 280) {
    const [first, ...rest] = content.split(/(?<=[.?!])\s+/);
    const heading = first.endsWith('?') ? first : rest.at(-1)?.endsWith('?') ? rest.pop()! : first;
    const hint = heading === first ? rest : [first, ...rest];
    return <div className="chat-intro">
      <h1>{heading}</h1>
      {!!hint.length && <p>{hint.join(' ')}</p>}
    </div>;
  }

  const [title, ...lines] = content.split('\n');
  return <div className={'chat-line ' + role}>
    {role === 'assistant' && <BrandMark />}
    {report && lines.length
      ? <div className="report-message">
          <strong>{title}</strong>
          <p>{lines[0]}</p>
          {lines.length > 1 && <details>
            <summary>Как получился результат <ChevronDown size={16} aria-hidden /></summary>
            {lines.slice(1).map((line, index) => <p key={index}>{line}</p>)}
          </details>}
        </div>
      : <div className="message-text">{content}</div>}
    <CopyMessage content={content} />
  </div>;
}

export function ReviewFacts({ session, keep }: { session: WizardSession; keep: (next: WizardSession) => void }) {
  const { draft } = session;
  return <section className="review-facts">
    <h2>Проверьте данные</h2>
    <p>{[session.companyName, draft.process].filter(Boolean).join(' · ')}</p>
    <dl>{factFields.map(({ label, key, unit }) =>
      <div key={key}><dt>{label}</dt><dd>{draft[key]?.toLocaleString('ru-RU')} {key === 'monthlyVolume' ? 'оп./мес.' : unit}</dd></div>)}</dl>
    {session.effects?.length ? <p>{lossReview(session.effects)}</p> : null}
    <details>
      <summary>Готовность к внедрению <ChevronDown size={16} aria-hidden /></summary>
      {readinessFields.map(({ key, label }) => <div className="fact-status" key={key}>{label}
        <b>{draft.readiness[key] === null ? 'Неизвестно' : draft.readiness[key] ? 'Да' : 'Нет'}</b>
      </div>)}
    </details>
    <details>
      <summary>Откуда взялись цифры <ChevronDown size={16} aria-hidden /></summary>
      {factFields.map(({ key, label }) => <label key={key}>
        <span>{label}{session.formulas?.[key] && <small>{session.formulas[key]}</small>}</span>
        <select value={session.sources?.[key] ?? (session.demo ? 'demo' : 'reported')}
          onChange={event => keep({ ...session, sources: { ...session.sources, [key]: event.target.value } })}>
          {(['reported', 'approximate', 'crm', 'document', 'calculated', 'demo'] as const)
            .filter(item => item === 'calculated' ? session.formulas?.[key] : item !== 'demo' || session.demo)
            .map(item => <option key={item} value={item}>{sourceLabels[item]}</option>)}
        </select>
      </label>)}
      <small>Источники указываете вы. Роса не проверяет документы и CRM автоматически.</small>
    </details>
    <small>Прогнозные ставки взяты из демо-кейса. Проверьте их в показателях.</small>
  </section>;
}
