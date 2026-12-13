import { useState, type KeyboardEvent } from 'react';
import { BadgeCheck, Check, FileText, MessageSquare, Star, Store, X } from 'lucide-react';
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
          aria-controls={`workspace-panel-${tab}`} aria-selected={selected} aria-label={title} title={title}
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

function ProjectStack({ documents = false }: { documents?: boolean }) {
  const Icon = documents ? FileText : Store;
  return <div className="project-stack" data-documents={documents} aria-hidden="true">
    <i /><i /><i><Icon size={28} strokeWidth={1.7} /></i>
  </div>;
}

function CandidateCard({ candidate, featured, favorite, selected, toggleFavorite, choose }: {
  candidate: Candidate; featured: boolean; favorite: boolean; selected: boolean;
  toggleFavorite: () => void; choose: () => void;
}) {
  const demo = candidate.name.startsWith('Демо ·');
  const { economics } = candidate;
  return <article className="chat-candidate" data-featured={featured} data-selected={selected}>
    <div className="chat-candidate-heading">
      <div>
        <span>{formats[candidate.format]}</span>
        <h4>{candidate.name}</h4>
      </div>
      <button type="button" className="candidate-star" aria-label={`Избранное: ${candidate.name}`}
        aria-pressed={favorite} title={favorite ? 'Убрать из избранного' : 'Добавить в избранное'} onClick={toggleFavorite}>
        <Star size={18} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
    </div>
    <div className="candidate-score">
      <span>Оценка подбора</span><strong>{decimal.format(candidate.score)} / 100</strong>
      <meter min={0} max={100} value={candidate.score} aria-label="Оценка подбора" />
    </div>
    {demo && <small>Демонстрационный профиль. Цены и результаты кейсов вымышлены.</small>}
    {!demo && candidate.verification === 'verified_relevant' && <p className="candidate-verification"><BadgeCheck size={17} aria-hidden="true" /> Опыт по задаче подтверждён</p>}
    <p>{candidate.summary}</p>
    <dl className="candidate-costs">
      <div><dt>Внедрение</dt><dd>{rubles.format(candidate.setupPrice)}</dd></div>
      {candidate.deliveryDays !== null && <div><dt>Срок</dt><dd>{candidate.deliveryDays} дн.</dd></div>}
      {economics && <div><dt>Окупаемость с начала проекта</dt><dd>{economics.paybackMonths === null
        ? 'Не окупается' : decimal.format(economics.paybackMonths) + ' мес.'}</dd></div>}
      <div className="candidate-year" data-negative={candidate.netYear < 0}>
        <dt>Чистый эффект за первый год</dt><dd>{rubles.format(candidate.netYear)}</dd>
      </div>
    </dl>
    {candidate.netYear <= 0 && <strong>{candidate.netYear < 0 ? 'Не окупается за первый год' : 'За год выходит в ноль'}</strong>}
    <details>
      <summary>Почему подходит</summary>
      <dl className="candidate-facts">
        {candidate.skills.length > 0 && <><dt>Навыки</dt><dd>{candidate.skills.join(', ')}</dd></>}
        {candidate.verifiedIndustries.length > 0 && <><dt>Опыт в отраслях</dt><dd>{candidate.verifiedIndustries.map(key => industries[key]).join(', ')}</dd></>}
        {candidate.integrations.length > 0 && <><dt>Интеграции</dt><dd>{candidate.integrations.join(', ')}</dd></>}
        {economics && <>
          <dt>После запуска</dt><dd>{rubles.format(economics.netMonthly)} / мес.</dd>
          <dt>Предел цены за 12 месяцев</dt><dd>{rubles.format(economics.maxSetupPrice)}</dd>
        </>}
      </dl>
      {economics && <small>{economics.basis}</small>}
      <ul>{candidate.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
    </details>
    <button type="button" className={featured || selected ? 'button button-primary' : 'button button-outline'}
      aria-pressed={selected} title={selected ? 'Снять выбор' : undefined} onClick={choose}>
      {selected && <Check aria-hidden="true" size={18} />}
      {selected ? 'Выбран' : 'Выбрать'}
    </button>
  </article>;
}

export function ChatMarketplace({ result, favorites, selected, favorite, choose, waiting, error, start, eligible, calculated, onBackToChat }: {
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
  onBackToChat?: () => void;
}) {
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  if (waiting) return <p className="project-wait" role="status">Подбираем исполнителей по требованиям этого чата…</p>;
  if (!result) return <div className="chat-project-empty">
    <ProjectStack />
    <h3>{eligible ? 'Готовы подобрать исполнителя?' : calculated ? 'Пилот пока не рекомендован' : 'Сначала разберём задачу'}</h3>
    <p>{eligible
      ? 'Подтвердите рекомендацию и уточните требования к исполнителю. Роса сравнит опыт, стоимость и сроки.'
      : calculated ? 'Вернитесь в чат, чтобы посмотреть расчёт и обсудить другие варианты.' :
        'После расчёта подтвердите рекомендацию о пилоте. Здесь появятся специалисты и студии под ваш проект.'}</p>
    {error && <p className="chat-project-error" role="alert">{error}</p>}
    {eligible ? <button className="button button-primary" type="button" onClick={start}>
      {error ? 'Повторить подбор' : 'Подобрать исполнителей'}
    </button> : onBackToChat && <button className="button button-primary" type="button" onClick={onBackToChat}>
      <MessageSquare size={17} aria-hidden="true" /> Продолжить в чате
    </button>}
  </div>;
  if (!result.matches.length) return <div className="chat-project-empty">
    <ProjectStack />
    <h3>Подходящих исполнителей пока нет</h3>
    {result.reasons.map(reason => <p key={reason}>{reason}</p>)}
    {error && <p className="chat-project-error" role="alert">{error}</p>}
    <button className="button button-outline" type="button" onClick={start}>Обновить подбор</button>
  </div>;
  const matches = result.matches.map((candidate, rank) => ({ candidate, rank }));
  const saved = matches.filter(({ candidate }) => favorites.includes(candidate.id));
  const shown = favoriteOnly ? saved : matches;
  const featured = shown.filter(({ rank, candidate }) => rank < 3 && candidate.netYear > 0);
  const rest = shown.filter(({ rank, candidate }) => rank >= 3 || candidate.netYear <= 0);
  const card = ({ candidate, rank }: typeof matches[number]) => <CandidateCard key={candidate.id}
    candidate={candidate} featured={rank < 3 && candidate.netYear > 0} favorite={favorites.includes(candidate.id)} selected={selected === candidate.id}
    toggleFavorite={() => favorite(candidate.id)} choose={() => choose(candidate.id)} />;
  return <>
    <div className="chat-project-toolbar">
      <div className="market-filter" role="group" aria-label="Показать исполнителей">
        <button type="button" aria-pressed={!favoriteOnly} onClick={() => setFavoriteOnly(false)}>
          Все <span>{matches.length}</span>
        </button>
        <button type="button" aria-pressed={favoriteOnly} onClick={() => setFavoriteOnly(true)}>
          <Star size={15} aria-hidden="true" /> Избранное <span>{saved.length}</span>
        </button>
      </div>
      <p>Рекомендуемый формат — {formats[result.suggestedFormat].toLowerCase()}</p>
    </div>
    {featured.length > 0 && <section><h3 className="chat-project-section-title">Лучшие совпадения</h3><div className="chat-candidate-grid">{featured.map(card)}</div></section>}
    {rest.length > 0 && <section><h3 className="chat-project-section-title">{featured.length ? 'Остальные предложения' : 'Исполнители'}</h3><div className="chat-candidate-grid">{rest.map(card)}</div></section>}
    {!shown.length && <div className="chat-project-empty">
      <Star size={36} aria-hidden="true" />
      <h3>В избранном пока пусто</h3>
      <p>Нажмите звезду на карточке исполнителя, чтобы сохранить его для этого проекта.</p>
      <button type="button" className="button button-outline" onClick={() => setFavoriteOnly(false)}>Все исполнители</button>
    </div>}
    {error && <p className="chat-project-error" role="alert">{error}</p>}
    {shown.length > 0 && <button className="button button-outline" type="button" onClick={start}>Обновить подбор</button>}
  </>;
}

const passportDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

export function ChatPassportArchive({ passports, activeChatId, waiting, error, regenerate, onBackToChat }: {
  passports: PassportEntry[]; activeChatId: string; waiting: boolean; error: string; regenerate?: () => void; onBackToChat?: () => void;
}) {
  const [selected, setSelected] = useState<PassportEntry>();
  if (selected) {
    function backToList() {
      const index = passports.findIndex(item => item.chatId === selected?.chatId && item.key === selected.key);
      setSelected(undefined);
      requestAnimationFrame(() => document.getElementById(`passport-entry-${index}`)?.focus());
    }
    return <ProjectPassport session={selected} report={selected.report} data={selected.data} error={null}
      pending={false} back={backToList} backLabel="К списку паспортов" retry={() => undefined} />;
  }
  if (!passports.length && !waiting && !regenerate && !error) return <div className="chat-project-empty">
    <ProjectStack documents />
    <h3>Здесь появится первый паспорт</h3>
    <p>Завершите расчёт в чате и откройте эту вкладку. Роса соберёт данные проекта и рекомендации в один документ.</p>
    {onBackToChat && <button className="button button-primary" type="button" onClick={onBackToChat}>
      <MessageSquare size={17} aria-hidden="true" /> Продолжить в чате
    </button>}
  </div>;
  return <>
    {waiting && <p className="project-wait" role="status">Готовим паспорт текущего проекта…</p>}
    {error && <p className="chat-project-error" role="alert">{error}</p>}
    {regenerate && <button className="button button-outline" type="button" disabled={waiting} onClick={regenerate}>
      <FileText size={17} aria-hidden="true" /> Сформировать паспорт текущего расчёта
    </button>}
    {passports.length > 0 && <ul className="chat-passport-list">
      {passports.map((item, index) => <li key={item.chatId + item.key}>
        <button type="button" id={`passport-entry-${index}`} onClick={event => {
          const pane = event.currentTarget.closest<HTMLElement>('[role="tabpanel"]');
          pane?.scrollTo({ top: 0 });
          pane?.focus({ preventScroll: true });
          setSelected(item);
        }}>
          <span className="archive-paper" aria-hidden="true"><FileText size={21}/></span>
          <span className="archive-info">
            <strong>{item.report.input.process}</strong>
            <span>{[item.companyName, item.report.project ? 'С требованиями к исполнителю' : 'Исходный расчёт'].filter(Boolean).join(' · ')}</span>
          </span>
          <span className="archive-date">
            {item.chatId === activeChatId && <span>Текущий чат</span>}
            <time dateTime={new Date(item.createdAt).toISOString()}>{passportDate.format(item.createdAt)}</time>
          </span>
        </button>
      </li>)}
    </ul>}
  </>;
}
