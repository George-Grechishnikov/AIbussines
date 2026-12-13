import { useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, BadgeCheck, FileText, MessageSquare, Star, Store, X } from 'lucide-react';
import type { ChatMarketplaceResponse } from '@/shared/marketplace';
import { formats, industries } from '@/shared/matching';
import { decimal, rubles, type ChatPassport } from '@/lib/client/diagnostic';
import { ProjectPassport } from './project-passport';

export type PassportEntry = ChatPassport & { chatId: string };

const workspaceTabs = {
  chat: { icon: MessageSquare },
  marketplace: { title: 'Маркетплейс', icon: Store },
  passports: { title: 'Паспорта проектов', icon: FileText },
};
export type WorkspaceTab = keyof typeof workspaceTabs;

export function focusWorkspaceTab(tab: WorkspaceTab) {
  requestAnimationFrame(() => document.getElementById(`workspace-tab-${tab}`)?.focus());
}

export function ChatWorkspaceTabs({ tabs, active, chatTitle, select, close }: {
  tabs: WorkspaceTab[];
  active: WorkspaceTab;
  chatTitle: string;
  select: (tab: WorkspaceTab) => void;
  close: (tab: WorkspaceTab) => void;
}) {
  function navigate(event: KeyboardEvent<HTMLButtonElement>, tab: WorkspaceTab) {
    const index = tabs.indexOf(tab);
    let next: WorkspaceTab;
    switch (event.key) {
      case 'ArrowLeft': next = tabs[(index - 1 + tabs.length) % tabs.length]; break;
      case 'ArrowRight': next = tabs[(index + 1) % tabs.length]; break;
      case 'Home': next = tabs[0]; break;
      case 'End': next = tabs[tabs.length - 1]; break;
      case 'Delete':
        if (tab === 'chat') return;
        event.preventDefault();
        close(tab);
        return;
      default: return;
    }
    event.preventDefault();
    select(next);
    focusWorkspaceTab(next);
  }

  return <div className="chat-tabstrip" role="tablist" aria-label="Рабочие вкладки">
    {tabs.map(tab => {
      const { icon: Icon } = workspaceTabs[tab];
      const title = tab === 'chat' ? chatTitle : workspaceTabs[tab].title;
      const selected = tab === active;
      return <div key={tab} role="presentation" className="chat-tab-item" data-active={selected}>
        <button type="button" className="chat-tab" role="tab" id={`workspace-tab-${tab}`}
          aria-controls={`workspace-panel-${tab}`} aria-selected={selected} title={tab === 'chat' ? title : undefined}
          tabIndex={selected ? 0 : -1} onClick={() => select(tab)} onKeyDown={event => navigate(event, tab)}>
          <Icon size={16} aria-hidden="true" /><span>{title}</span>
        </button>
        {tab !== 'chat' && <button type="button" className="chat-tab-close" aria-label={`Закрыть вкладку «${title}»`}
          tabIndex={-1} title="Закрыть вкладку" onClick={() => close(tab)}><X size={15} aria-hidden="true" /></button>}
      </div>;
    })}
  </div>;
}

type Candidate = ChatMarketplaceResponse['matches'][number];

function CandidateCard({ candidate, featured, favorite, selected, toggleFavorite, choose }: {
  candidate: Candidate; featured: boolean; favorite: boolean; selected: boolean;
  toggleFavorite: () => void; choose: () => void;
}) {
  return <article className="chat-candidate" data-featured={featured} data-selected={selected}>
    <div className="chat-candidate-heading">
      <div><h3>{candidate.name}</h3><span>{formats[candidate.format]} · {decimal.format(candidate.score)} из 100</span></div>
      <button type="button" className="button button-outline" aria-label={`Избранное: ${candidate.name}`}
        aria-pressed={favorite} onClick={toggleFavorite}><Star size={18} fill={favorite ? 'currentColor' : 'none'} /></button>
    </div>
    {candidate.name.startsWith('Демо ·') && <small>Демонстрационный профиль. Цены и результаты кейсов вымышлены.</small>}
    {!candidate.name.startsWith('Демо ·') && candidate.verification === 'verified_relevant' && <p className="candidate-verification"><BadgeCheck size={17} /> Релевантный опыт подтверждён</p>}
    <p>{candidate.summary}</p>
    <dl>
      {candidate.skills.length > 0 && <><dt>Навыки</dt><dd>{candidate.skills.join(', ')}</dd></>}
      {candidate.verifiedIndustries.length > 0 && <><dt>Опыт в отраслях</dt><dd>{candidate.verifiedIndustries.map(key => industries[key]).join(', ')}</dd></>}
      {candidate.integrations.length > 0 && <><dt>Интеграции</dt><dd>{candidate.integrations.join(', ')}</dd></>}
      <dt>Внедрение</dt><dd>{rubles.format(candidate.setupPrice)}{candidate.deliveryDays !== null && ` · ${candidate.deliveryDays} дн.`}</dd>
      {candidate.economics && <>
        <dt>После запуска</dt><dd>{rubles.format(candidate.economics.netMonthly)} / мес.</dd>
        <dt>Окупаемость с начала проекта</dt><dd>{candidate.economics.paybackMonths === null
          ? 'Не окупается' : decimal.format(candidate.economics.paybackMonths) + ' мес.'}</dd>
        <dt>Предел цены за 12 месяцев</dt><dd>{rubles.format(candidate.economics.maxSetupPrice)}</dd>
      </>}
      <dt>Чистый эффект за первый год</dt><dd><strong>{rubles.format(candidate.netYear)}</strong></dd>
    </dl>
    {candidate.netYear <= 0 && <strong>{candidate.netYear < 0 ? 'Не окупается за первый год' : 'За год выходит в ноль'}</strong>}
    {candidate.economics && <small>{candidate.economics.basis}</small>}
    <details><summary>Почему подходит</summary><ul>{candidate.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></details>
    <div className="chat-project-actions">
      <button type="button" className={selected ? 'button button-outline' : 'button button-primary'} aria-pressed={selected} onClick={choose}>
        {selected ? 'Выбран' : 'Выбрать'}
      </button>
      {candidate.contactUrl && <a className="button button-outline" href={candidate.contactUrl} target="_blank" rel="noopener noreferrer">
        Связаться <ArrowUpRight size={16} aria-hidden="true" />
      </a>}
    </div>
    {!candidate.contactUrl && <small>Исполнитель пока не добавил контакт.</small>}
  </article>;
}

export function ChatMarketplace({ result, favorites, selected, favorite, choose, waiting, error, start, eligible, calculated }: {
  result?: ChatMarketplaceResponse;
  favorites: string[];
  selected?: string;
  favorite: (id: string) => void;
  choose: (id: string) => void;
  waiting: boolean;
  error: string;
  start: () => void;
  eligible: boolean;
  calculated: boolean;
}) {
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  if (waiting) return <p role="status">Подбираем исполнителей по требованиям этого чата…</p>;
  if (!result) return <div className="chat-project-empty">
    <p>{eligible
      ? 'Подтвердите рекомендацию и уточните требования, чтобы открыть подбор.'
      : calculated ? 'По текущему расчёту ядро пока не рекомендует пилот.' :
        'Здесь появятся исполнители после расчёта и подтверждения рекомендации о пилоте.'}</p>
    {error && <p className="chat-project-error" role="alert">{error}</p>}
    {eligible && !waiting && <button className="button button-primary" type="button" onClick={start}>
      {error ? 'Повторить подбор' : 'Подобрать исполнителей'}
    </button>}
  </div>;
  if (!result.matches.length) return <div className="chat-project-empty">
    {result.reasons.map(reason => <p key={reason}>{reason}</p>)}
    {error && <p className="chat-project-error" role="alert">{error}</p>}
    <button className="button button-outline" type="button" onClick={start} disabled={waiting}>{waiting ? 'Обновляем…' : 'Обновить подбор'}</button>
  </div>;
  const matches = result.matches.map((candidate, rank) => ({ candidate, rank }));
  const shown = favoriteOnly ? matches.filter(({ candidate }) => favorites.includes(candidate.id)) : matches;
  const featured = shown.filter(({ rank, candidate }) => rank < 3 && candidate.netYear > 0);
  const rest = shown.filter(({ rank, candidate }) => rank >= 3 || candidate.netYear <= 0);
  const card = ({ candidate, rank }: typeof matches[number]) => <CandidateCard key={candidate.id}
    candidate={candidate} featured={rank < 3 && candidate.netYear > 0} favorite={favorites.includes(candidate.id)} selected={selected === candidate.id}
    toggleFavorite={() => favorite(candidate.id)} choose={() => choose(candidate.id)} />;
  return <>
    <div className="chat-project-toolbar">
      <p>Подходят {matches.length} · Рекомендуемый формат: {formats[result.suggestedFormat].toLowerCase()}</p>
      <button className="button button-outline" type="button" aria-pressed={favoriteOnly} onClick={() => setFavoriteOnly(!favoriteOnly)}>
        <Star size={16} aria-hidden="true" /> Избранное ({matches.filter(({ candidate }) => favorites.includes(candidate.id)).length})
      </button>
    </div>
    {featured.length > 0 && <section><h3 className="chat-project-section-title">Лучшие совпадения</h3><div className="chat-candidate-grid">{featured.map(card)}</div></section>}
    {rest.length > 0 && <section><h3 className="chat-project-section-title">Остальные предложения</h3><div className="chat-candidate-grid">{rest.map(card)}</div></section>}
    {!shown.length && <p>Добавьте исполнителей в избранное, чтобы вернуться к ним.</p>}
    {error && <p className="chat-project-error" role="alert">{error}</p>}
    <button className="button button-outline" type="button" onClick={start} disabled={waiting}>{waiting ? 'Обновляем…' : 'Обновить подбор'}</button>
  </>;
}

const passportDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

export function ChatPassportArchive({ passports, activeChatId, waiting, error, regenerate }: {
  passports: PassportEntry[]; activeChatId: string; waiting: boolean; error: string; regenerate?: () => void;
}) {
  const [selected, setSelected] = useState<PassportEntry>();
  if (selected) return <>
    <ProjectPassport session={selected} report={selected.report} data={selected.data} error={null}
      pending={false} back={() => setSelected(undefined)} backLabel="К списку паспортов" retry={() => undefined} />
  </>;
  return <>
    {waiting && <p role="status">Готовим паспорт текущего проекта…</p>}
    {error && <p className="chat-project-error" role="alert">{error}</p>}
    {!passports.length && !waiting && <p>Паспорта появятся здесь после расчёта в чате.</p>}
    {regenerate && <button className="button button-outline" type="button" disabled={waiting} onClick={regenerate}>Сформировать паспорт текущего расчёта</button>}
    {passports.length > 0 && <ul className="chat-passport-list">
      {passports.map(item => <li key={item.chatId + item.key}>
        <button type="button" onClick={() => setSelected(item)}>
          <strong>{item.report.input.process}</strong>
          <span>{[item.companyName, item.report.project ? 'С требованиями к исполнителю' : 'Исходный расчёт',
            item.chatId === activeChatId ? 'Текущий чат' : null, passportDate.format(item.createdAt)].filter(Boolean).join(' · ')}</span>
        </button>
      </li>)}
    </ul>}
  </>;
}
