'use client';

import { demoAccount } from '@/lib/client/demo-account';
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, CodeXml, LockKeyhole, LogOut, Mail, Moon, Pause, Play, Plus, Sun, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { account, openChat, workspace, type Profile } from '@/lib/client/cabinet';
import { markCompanyChat, persistAccountChat, restoreAccountChat } from '@/lib/client/chat-workspace';
import { clearSession, type WizardSession } from '@/lib/client/diagnostic';
import type { Company, Role } from '@/shared/workspace';
import { industries } from '@/shared/matching';
import { useWorkspaceTheme } from './use-workspace-theme';
import { ClosingTiles } from './ui/closing-tiles-sphere';
import { Brand } from './brand';
import { CabinetReports } from './cabinet-reports';

const roles: Record<Role,string> = {owner:'Владелец', editor:'Редактор', viewer:'Просмотр'};
type Page = 'reports' | 'team' | 'settings' | 'create' | 'save';
const labels = {reports:'Диагностики', team:'Команда', settings:'Компания', create:'Новая компания', save:'Сохранение отчёта'};
function fields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
}

export function EntrepreneurCabinet({ returnToChat, startRegistration }: {
  returnToChat: boolean;
  startRegistration: boolean;
}) {
  const router = useRouter();
  const { theme, switchTheme } = useWorkspaceTheme();
  const [user, setUser] = useState<Profile | null>(null);
  const [register, setRegister] = useState(startRegistration);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selected, setSelected] = useState('');
  const [page, setPage] = useState<Page>('reports');
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<WizardSession | null>(null);
  const [savedId, setSavedId] = useState<string>();
  const [token, setToken] = useState('');
  const request = useRef({key:'', id:''});
  const company = companies.find(item => item.id === selected) ?? companies[0];
  const report = pending?.report;

  function navigate(next:Page) {
    setPage(next);
    setError('');
    setNotice('');
    setToken('');
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await work(); }
    catch (e) { setError(e instanceof Error && e.name === 'Error' ? e.message : 'Не удалось связаться с сервером. Повторите попытку.'); }
    finally { setBusy(false); setReady(true); }
  }

  async function load(profile: Profile | null, draft: WizardSession | null) {
    setUser(profile);
    if (!profile) return;
    if (returnToChat) {
      router.replace('/chat');
      return;
    }
    const data = await workspace();
    setCompanies(data.companies);
    const chosen = data.companies.find(c => c.id === draft?.companyId)
      ?? data.companies.find(c => c.id === sessionStorage.getItem('rosa.company'));
    setSelected(chosen?.id ?? data.companies[0]?.id ?? '');
    navigate(!data.companies.length ? 'create' : draft?.report ? 'save' : 'reports');
  }

  const initialize = useEffectEvent(load);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const saving = new URLSearchParams(location.search).has('save');
      setRegister(saving || startRegistration);
      void run(async () => {
        const { user: profile } = await account();
        const draft = saving && profile ? restoreAccountChat(profile.id) : null;
        setPending(draft);
        await initialize(profile, draft);
        if (saving && profile && !draft?.report) setError('Не нашли расчёт в этой вкладке. Вернитесь в чат и повторите расчёт.');
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [startRegistration]);

  function login(event: FormEvent<HTMLFormElement>) {
    const values = fields(event);
    void run(async () => {
      const response = account({action:register ? 'register' : 'login', ...values});
      const animate = register && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const [{ user: profile }] = await Promise.all([
        response,
        animate ? new Promise(resolve => window.setTimeout(resolve, 620)) : undefined,
      ]);
      const saving = new URLSearchParams(location.search).has('save');
      const draft = saving && profile ? restoreAccountChat(profile.id) : null;
      setPending(draft);
      await load(profile, draft);
      if (saving && !draft?.report) setError('Не нашли расчёт в этой вкладке. Вернитесь в чат и повторите расчёт.');
    });
  }

  function logout() {
    void run(async () => {
      await account({action:'logout'});
      clearSession();
      sessionStorage.removeItem('rosa.company');
      location.replace('/entrepreneur');
    });
  }

  function change(action:string, values:object) {
    void run(async () => {
      const data = await workspace({action, ...values});
      setCompanies(data.companies);
      if (data.companyId) {
        setSelected(data.companyId);
        sessionStorage.setItem('rosa.company', data.companyId);
      }
      if (action === 'invite') {
        setToken(data.token ?? '');
        return;
      }
      if (action === 'remove') return setNotice('Доступ отозван.');
      if (action === 'update') return setNotice('Данные компании обновлены.');
      if (action === 'save' && pending) {
        const owner = data.companies.find(c => c.id === data.companyId);
        const saved = owner?.reports.find(item => item.id === data.reportId);
        if (!owner || !saved) throw new Error('Проверьте историю расчётов и повторите загрузку.');
        if (user) {
          persistAccountChat(user.id, {...pending, companyId:owner.id, companyName:owner.name, processId:saved.processId, report:saved});
          markCompanyChat(user.id);
        }
        setSavedId(saved.id);
        setPending(null);
        history.replaceState(null,'','/entrepreneur');
        navigate('reports');
        setNotice('Расчёт сохранён · ' + owner.name + ' · версия ' + saved.version);
      } else navigate(report ? 'save' : 'reports');
    });
  }

  function save() {
    if (!company || !report) return;
    const values = {
      companyId:company.id, input:report.input, project:report.project,
      processId:pending?.companyId === company.id ? pending.processId : undefined,
    };
    const key = JSON.stringify(values);
    if (request.current.key !== key) request.current = {key, id:crypto.randomUUID()};
    change('save',{...values,requestId:request.current.id});
  }

  if (ready && !user && register) {
    return <EntrepreneurRegistration
      theme={theme} switchTheme={switchTheme} returnToChat={returnToChat}
      busy={busy} error={error} onSubmit={login}
      onLogin={() => {setRegister(false); setError('');}}
    />;
  }

  const accept = <form className="cab-form" onSubmit={event => change('accept',fields(event))}>
    <label>Код приглашения<input name="token" required maxLength={128}/></label>
    <button className="button button-outline">Принять приглашение</button>
  </form>;

  return <main className="workspace-shell cabinet" data-theme={theme} id="main">
    <header className="cab-head print-hidden">
      <Brand/>
      <a href="/chat"><ArrowLeft size={16}/>К чату</a>
      <button onClick={switchTheme} aria-label="Сменить тему">{theme === 'light' ? <Moon size={18}/> : <Sun size={18}/>}</button>
      {user && <button disabled={busy} onClick={logout}><LogOut size={17}/>Выйти</button>}
    </header>
    <fieldset disabled={busy} className="cab-body" aria-busy={busy}>
      {error && <p className="cab-error" role="alert">{error}</p>}
      {notice && <p className="cab-notice" role="status">{notice}</p>}
      {!ready || (returnToChat && user) ? <p role="status">{returnToChat && user ? 'Возвращаемся в чат…' : 'Открываем кабинет…'}</p> : !user ? <section className="cab-card cab-login">
        <small>{report ? 'Расчёт готов' : 'Кабинет предпринимателя'}</small>
        <h1>С возвращением</h1>
        <p>{report ? 'После входа выберите компанию для сохранения расчёта. Данные останутся в этой вкладке.' : returnToChat ? 'После входа откроется чат для диагностики вашего бизнеса.' : 'Все процессы, версии расчётов и проекты вашей компании в одном месте.'}</p>
        <form {...demoAccount('ownerLogin')} className="cab-form" onSubmit={login}>
          {process.env.NODE_ENV === 'development' && <small>Демо · Tab заполнит данные для входа.</small>}
          <label>Электронная почта<input type="email" name="email" required autoComplete="email" maxLength={254}/></label>
          <label>Пароль<input type="password" autoComplete="current-password" name="password" required minLength={8} maxLength={128} placeholder="От 8 символов"/></label>
          <button className="button button-primary">Войти</button>
        </form>
        <button className="cab-link" onClick={() => {setRegister(true); setError('');}}>
          Создать аккаунт
        </button>
        <Link className="cab-developer" href="/developer">Кабинет разработчика <ArrowUpRight size={17} aria-hidden="true" /></Link>
      </section> : <>
        <div className="cab-row print-hidden">
          <div><small>{user.name} · {user.email}</small><h1>{labels[page]}</h1></div>
          {company && <select aria-label="Выбрать компанию" value={company.id} onChange={event => {
            setSelected(event.target.value);
            sessionStorage.setItem('rosa.company',event.target.value);
            navigate(report ? 'save' : 'reports');
          }}>{companies.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}</select>}
        </div>
        <nav className="cab-tabs print-hidden">
          {company && (['reports','team','settings'] as const).map(item =>
            <button key={item} aria-pressed={page === item} onClick={() => navigate(item)}>{labels[item]}</button>)}
          {company && report && <button aria-pressed={page==='save'} onClick={() => navigate('save')}>Сохранить отчёт</button>}
          {company && <button aria-pressed={page==='create'} onClick={() => navigate('create')}><Plus size={16}/>Компания</button>}
          {company && !report && page==='reports' && company.role !== 'viewer' &&
            <button className="button button-primary" onClick={() => openChat(user.id, company)}>Новая диагностика</button>}
        </nav>
        {page === 'reports' && company && <CabinetReports accountId={user.id} key={company.id + savedId} company={company} savedId={savedId}/>}
        {page === 'save' && report && company && <section className="cab-card cab-narrow">
          <small>{company.name}</small><h2>{report.input.process}</h2>
          <p>Сохраним подтверждённые показатели, допущения, результат и заполненные требования. Переписка и звук в отчёт не попадут.</p>
          {company.role === 'viewer' ? <p>У вас доступ только для чтения. Выберите другую компанию или создайте свою.</p> :
          <button className="button button-primary" onClick={save}>{pending?.companyId === company.id && pending.processId ? 'Сохранить новую версию' : 'Сохранить расчёт'}</button>}
        </section>}
        {(page==='create' || page==='settings') && <section className="cab-card cab-narrow" key={page+selected}>
          <h2>{page==='create' ? 'Расскажите о компании' : company?.name}</h2>
          {page==='settings' && company?.role !== 'owner' ? <p>{company?.industry} · {company && roles[company.role]}</p> :
          <form {...(page === 'create' ? demoAccount('company') : {})} className="cab-form" onSubmit={event => change(page==='create'?'create':'update',
            {...fields(event), ...(page==='settings'?{companyId:company.id}:{})})}>
            <label>Название компании<input name="name" required maxLength={150} defaultValue={page==='settings'?company?.name:''}/></label>
            <label>Отрасль<input name="industry" list="industry-list" maxLength={150} defaultValue={page==='settings'?company?.industry:
              pending?.projectDraft.industry ? industries[pending.projectDraft.industry] : ''}/></label>
            <datalist id="industry-list">{Object.values(industries).map(name => <option key={name}>{name}</option>)}</datalist>
            <button className="button button-primary">{page==='create'?'Создать компанию':'Сохранить изменения'}</button>
          </form>}
          {!company && <details><summary>Есть приглашение в команду?</summary>{accept}</details>}
        </section>}
        {page==='team' && company && <div className="cab-grid">
          <section className="cab-card"><h2>Участники</h2>
            {company.members.map(member => <div className="cab-member" key={member.id}>
              <strong>{member.name}</strong><p>{member.email} · {roles[member.role]}</p>
              {company.role==='owner' && member.role!=='owner' && <button onClick={() => {
                if (confirm('Отозвать доступ для ' + member.email + '?')) change('remove',{companyId:company.id,userId:member.id});
              }}>Отозвать доступ</button>}
            </div>)}
          </section>
          <section className="cab-card">
            {company.role==='owner' && <>
              <h2>Пригласить коллегу</h2><p>Укажите почту зарегистрированного участника. Передайте код лично. Он действует сутки и подходит для одного входа в команду.</p>
              <form className="cab-form" onSubmit={event => {setToken('');change('invite',{companyId:company.id,...fields(event)});}}>
                <label>Почта коллеги<input type="email" required name="email"/></label>
                <label>Доступ<select name="role"><option value="viewer">Просмотр</option><option value="editor">Редактор</option></select></label>
                <button className="button button-primary">Создать приглашение</button>
                {token && <label>Код для коллеги<input readOnly value={token} onFocus={event => event.currentTarget.select()}/></label>}
              </form>
            </>}
            <details><summary>Вступить в другую команду</summary>{accept}</details>
          </section>
        </div>}
      </>}
    </fieldset>
  </main>;
}

function EntrepreneurRegistration({ theme, switchTheme, returnToChat, busy, error, onSubmit, onLogin }: {
  theme: 'light' | 'dark';
  switchTheme: () => void;
  returnToChat: boolean;
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onLogin: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const [scattered, setScattered] = useState(false);

  useEffect(() => {
    if (!scattered) return;
    const timer = window.setTimeout(() => setScattered(false), 1050);
    return () => window.clearTimeout(timer);
  }, [scattered]);

  return <main className="workspace-shell auth-page cab-signup" data-theme={theme} id="main">
    <ClosingTiles paused={paused} scattered={scattered || busy} onScatter={() => setScattered(true)} />
    <header className="auth-header">
      <Brand />
      <a className="auth-back" href="/chat"><ArrowLeft size={16} aria-hidden="true"/>К чату</a>
      <button onClick={switchTheme} aria-label="Сменить тему">{theme === 'light' ? <Moon size={18}/> : <Sun size={18}/>}</button>
    </header>
    <div className="auth-main">
      <fieldset className="auth-card" data-sphere-safe="" disabled={busy} aria-busy={busy} aria-labelledby="registration-title">
        <h1 id="registration-title">Создайте кабинет предпринимателя</h1>
        <p className="auth-explainer">{returnToChat ? 'После регистрации откроется чат для диагностики вашего бизнеса.' : 'Все процессы, версии расчётов и проекты вашей компании в одном месте.'}</p>
        {error && <p className="cab-error" role="alert">{error}</p>}
        <form {...demoAccount('ownerSignup')} className="auth-form" onSubmit={event => { setScattered(true); onSubmit(event); }}>
          {process.env.NODE_ENV === 'development' && <small>Демо · Tab заполнит новый профиль.</small>}
          <label className="auth-name">
            <UserRound size={19} aria-hidden="true" />
            <span className="sr-only">Ваше имя</span>
            <input name="name" placeholder="Ваше имя" autoComplete="name" required maxLength={80}/>
          </label>
          <label className="auth-name">
            <Mail size={19} aria-hidden="true" />
            <span className="sr-only">Электронная почта</span>
            <input type="email" name="email" placeholder="Электронная почта" required autoComplete="email" maxLength={254}/>
          </label>
          <label className="auth-name">
            <LockKeyhole size={19} aria-hidden="true" />
            <span className="sr-only">Пароль</span>
            <input type="password" autoComplete="new-password" name="password" required minLength={8} maxLength={128} placeholder="Пароль от 8 символов"/>
          </label>
          <button className="auth-action">{busy ? 'Создаём кабинет…' : 'Создать кабинет'}<ArrowUpRight size={22} aria-hidden="true" /></button>
        </form>
        <button type="button" className="auth-guest" onClick={onLogin}>Уже есть аккаунт? Войти</button>
        <Link className="auth-cabinet" href="/developer"><CodeXml size={18} aria-hidden="true"/>Кабинет разработчика <ArrowUpRight size={17} aria-hidden="true" /></Link>
      </fieldset>
    </div>
    <button type="button" className="auth-pause" aria-label={paused ? 'Продолжить вращение' : 'Остановить вращение'} onClick={() => setPaused(!paused)}>
      {paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
    </button>
  </main>;
}
