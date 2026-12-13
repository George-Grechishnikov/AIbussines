"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BadgeCheck, ChevronRight, Github, LogOut, Pencil, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/brand";
import type { CaseRecord, DeveloperCase, DeveloperProfile, ProfileRecord } from "@/shared/marketplace";
import { demoModerationDelayMs, type DemoModerationMode } from "@/shared/marketplace";
import { formats, industries, tasks, metrics } from "@/shared/matching";
import { Credentials } from "./credentials";
import { Reviews, Moderation } from "./reviews";
import { CaseEditor, ProfileEditor, strategies } from "./editor";

type Account = { id:string; moderator:boolean; hasPassword:boolean; github:boolean; login: string|null; profile: ProfileRecord | null; cases: CaseRecord[] };
type Screen = "reviews" | "moderation" | "profile" | "cases" | "case";
const status = {
  draft: "Черновик", pending: "На проверке", rejected: "Нужны правки",
  approved: "Подтверждён", published: "Опубликован", paused: "Снят с подбора",
};

import { RequestError, send } from "./request";

function Status({ record }: { record: ProfileRecord | CaseRecord }) {
  return <span className="dev-status" data-status={record.status}>{status[record.status]}</span>;
}

function Summary({ item }: { item: ProfileRecord | CaseRecord }) {
  const info = item.details;
  return <div className="dev-summary">
    {item.reviewNote && item.reviewNote !== "Демонстрационная модерация" && <div className="dev-note"><strong>Комментарий модератора</strong><p>{item.reviewNote}</p></div>}
    {"name" in info ? <>
      <h2>{info.name}</h2><p>{info.summary}</p>
      <dl>
        <dt>Формат</dt><dd>{formats[info.format]} · {info.availablePeople} чел.</dd>
        <dt>Направления</dt><dd>{info.strategies.map(key => strategies[key]).join(", ")}</dd>
        <dt>Задачи</dt><dd>{info.tasks.map(key => tasks[key]).join(", ")}</dd>
        <dt>Навыки</dt><dd>{info.skills.join(", ") || "Не указаны"}</dd>
        <dt>Интеграции</dt><dd>{info.integrations.join(", ") || "Не указаны"}</dd>
        <dt>Внедрение</dt><dd>{info.setupPrice.toLocaleString("ru-RU")} ₽ · {info.deliveryDays} дн.</dd>
        <dt>Поддержка</dt><dd>{info.support ? "Есть" : "Нет"}</dd>
      </dl>
    </> : <>
      <h2>{info.title}</h2><p>{info.contribution}</p>
      <dl>
        <dt>Отрасль</dt><dd>{industries[info.industry]}</dd>
        <dt>Задача</dt><dd>{tasks[info.task]}</dd>
        {info.result && <><dt>Результат</dt><dd>{metrics[info.result.metric].label} · {info.result.percent}%</dd></>}
        <dt>Материалы</dt><dd>{info.evidenceUrls.map((url, i) => <a key={i} href={url} target="_blank" rel="noopener noreferrer">{url}</a>)}</dd>
      </dl>
      {"experienceVerified" in item && item.experienceVerified && <div className="dev-verified">
        <BadgeCheck /> {item.kpiVerified ? "Опыт и результат подтверждены" : "Опыт подтверждён" + (info.result ? ". Результат не подтверждён" : "")}
      </div>}
    </>}
  </div>;
}

export function Workspace({ account, loginStatus, moderationMode }: { moderationMode?: DemoModerationMode; account: Account | null; loginStatus?: string }) {
  const demo = !account;
  const [profile, setProfile] = useState(account?.profile ?? null);
  const [cases, setCases] = useState(account?.cases ?? []);
  const [screen, setScreen] = useState<Screen>(loginStatus ? "reviews" : "profile");
  const [caseId, setCaseId] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError>();
  const [message, setMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const current = cases.find(item => item.id === caseId);
  const isProfile = screen === "profile";
  const record = isProfile ? profile : current;
  const form = (isProfile || screen === "case") && (!record || editing);
  const canSubmit = record && ["draft", "rejected", "paused"].includes(record.status);
  const quickReview = demo || moderationMode === "local"
    || (moderationMode === "tagged" && profile?.details.name.startsWith("Демо · "));
  const approved = cases.filter(item => item.experienceVerified).length;

  useEffect(() => {
    if (!quickReview || profile?.status !== "pending" || busy) return;
    let cancelled = false;
    async function check(submitted: ProfileRecord) {
      try {
        const updated: ProfileRecord | null = demo
          ? { ...submitted, status: "published", revision: submitted.revision + 1, reviewNote: "Демонстрационная модерация" }
          : (await send<{ profile: ProfileRecord | null }>("marketplace/profile", "GET")).profile;
        if (cancelled || !updated) return;
        setProfile(current => current?.revision === submitted.revision ? updated : current);
      } catch {
        if (!cancelled) setError(new RequestError(0, "Не удалось обновить статус. Нажмите «Обновить данные»."));
      }
    }
    const timer = window.setTimeout(() => void check(profile), demoModerationDelayMs + (demo ? 0 : 200));
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [profile, quickReview, demo, busy]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function open(next: Screen, id?: string, edit = false, notice = "") {
    if (dirty && !notice && !window.confirm("Выйти из формы и потерять несохранённые изменения?")) return;
    setScreen(next);
    setCaseId(id);
    setEditing(edit);
    setDirty(false);
    setError(undefined);
    setMessage(notice);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setMessage("");
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof RequestError ? reason : new RequestError(0, "Нет ответа от сервера. Проверьте соединение и обновите данные."));
      requestAnimationFrame(() => document.getElementById("dev-error")?.scrollIntoView({ block: "center" }));
    } finally { setBusy(false); }
  }

  function storeCase(item: CaseRecord, message: string) {
    setCases(prev => [item, ...prev.filter(other => other.id !== item.id)]);
    open("case", item.id, false, message);
  }

  function saveProfile(details: DeveloperProfile) {
    return run(async () => {
      const revision = profile?.revision ?? null;
      const saved: ProfileRecord = demo ?
        { id: "demo", revision: (revision ?? 0) + 1, details, status: "draft", reviewNote: null } :
        (await send<{ profile: ProfileRecord }>("marketplace/profile", "PUT", { details, revision })).profile;
      setProfile(saved);
      open("profile", undefined, false, "Черновик профиля сохранён.");
    });
  }

  function saveCase(details: DeveloperCase) {
    return run(async () => {
      const saved: CaseRecord = demo ?
        { id: current?.id ?? String(cases.length + 1), revision: (current?.revision ?? 0) + 1,
          details, status: "draft", reviewNote: null, experienceVerified: false, kpiVerified: false } :
        (await send<{ case: CaseRecord }>("marketplace/cases", current ? "PUT" : "POST",
          current ? { id: current.id, revision: current.revision, details } : details)).case;
      storeCase(saved, "Черновик кейса сохранён.");
    });
  }

  function changeStatus() {
    if (!record) return;
    const pending = record.status === "pending";
    if (!canSubmit && !window.confirm(pending ? "Отозвать заявку с проверки?" : isProfile
      ? "Снять профиль с подбора до повторной проверки?" : "Снять подтверждение кейса и вернуть его в черновики?")) return;
    return run(async () => {
      const revision = record.revision;
      const notice = canSubmit ? (demo ? "Демо отправки. Модератор не получит заявку." : "Заявка отправлена на проверку.")
        : pending ? "Заявка отозвана." : isProfile ? "Профиль снят с подбора." : "Кейс возвращён в черновики.";
      if (isProfile && profile) {
        const updated: ProfileRecord = demo ? { ...profile, revision: revision + 1, status: canSubmit ? "pending" : "paused" } :
          (await send<{ profile: ProfileRecord }>("marketplace/profile", "POST", { action: canSubmit ? "submit" : "pause", revision })).profile;
        setProfile(updated);
        open("profile", undefined, false, quickReview && canSubmit ? "" : notice);
      } else if (current) {
        const updated: CaseRecord = demo ? { ...current, revision: revision + 1, status: canSubmit ? "pending" : "draft" } :
          (await send<{ case: CaseRecord }>("marketplace/cases", "PATCH", { id: current.id, action: canSubmit ? "submit" : "withdraw", revision })).case;
        storeCase(updated, notice);
      }
    });
  }

  function refresh() {
    return run(async () => {
      const [owner, items] = await Promise.all([
        send<{ profile: ProfileRecord | null }>("marketplace/profile", "GET"),
        send<{ cases: CaseRecord[] }>("marketplace/cases", "GET"),
      ]);
      setProfile(owner.profile);
      setCases(items.cases);
      open(screen === "case" && !items.cases.some(item => item.id === caseId) ? "cases" : screen, caseId, false, "Данные обновлены.");
    });
  }

  function exit() {
    if ((dirty || demo) && !window.confirm(demo ? "Выйти и очистить данные демо?" : "Выйти без сохранения изменений?")) return;
    return run(async () => {
      if (!demo) await send("auth/session", "DELETE");
      setDirty(false);
      window.location.replace("/developer");
    });
  }

  const editorProps = { allowExamples: demo || process.env.NODE_ENV === "development", busy, onDirty: () => setDirty(true),
    cancel: record || !isProfile ? () => open(isProfile ? "profile" : current ? "case" : "cases", current?.id) : undefined };
  return <div className="dev-shell dev-work">
    <header className="dev-header">
      <Brand />
      <nav aria-label="Кабинет разработчика">
        <button disabled={busy} aria-current={isProfile ? "page" : undefined} onClick={() => { if (!isProfile || editing) open("profile"); }}>Профиль</button>
        <button disabled={busy} aria-current={screen === "case" || screen === "cases" ? "page" : undefined} onClick={() => open("cases")}>Кейсы <span>{cases.length}</span></button>
        <button disabled={busy} aria-current={screen==="reviews"?"page":undefined} onClick={() => open("reviews")}>Подтверждение опыта</button>
        {account?.moderator && <button aria-current={screen==="moderation"?"page":undefined} onClick={() => open("moderation")}>Модерация</button>}
      </nav>
      <div className="dev-user">
        {account?.login && <span><Github size={17} /> @{account.login}</span>}
        <button className="dev-link" disabled={busy} onClick={exit}><LogOut size={17} /> {demo ? "Выйти из демо" : "Выйти"}</button>
      </div>
    </header>
    {demo && <div className="dev-demo">Демо · Данные исчезнут при перезагрузке. Заявки остаются в этой вкладке.</div>}
    <main id="main" className="dev-grid">
      <div>
        {screen === "case" && <button className="dev-link dev-back" disabled={busy} onClick={() => open("cases")}><ArrowLeft size={17} /> Все кейсы</button>}
        <div className="dev-title">
          <h1 tabIndex={-1} ref={heading}>{screen==="reviews" ? "Подтверждение опыта" : screen==="moderation" ? "Модерация" : isProfile ? "Мой профиль" : screen === "cases" ? "Мои кейсы" : !current ? "Новый кейс" : "Кейс"}</h1>
          {record && <Status record={record} />}
          {!form && !demo && <button className="dev-refresh" disabled={busy} onClick={refresh} aria-label="Обновить данные" title="Обновить данные"><RefreshCw size={18}/></button>}
        </div>
        {isProfile && !form && quickReview && profile?.status === "pending" &&
          <p className="dev-success" role="status">Демо · Проверяем профиль…</p>}
        {isProfile && !form && profile?.status === "published" && profile.reviewNote === "Демонстрационная модерация" &&
          <p className="dev-success" role="status">Демо · Профиль одобрен и опубликован. Теперь можно добавить кейс.</p>}
        {message && <p className="dev-success" role="status">{message}</p>}
        {error && <div className="dev-alert" role="alert" id="dev-error">
          {error.message} {error.status === 401 ? <a href="/developer">Войти заново</a>
            : error.status === 409 && <button disabled={busy} onClick={() => {
              if (!dirty || window.confirm("Загрузить последнюю версию? Ваши правки будут потеряны.")) refresh();
            }}>Загрузить последнюю версию</button>}
        </div>}
        {isProfile && account && !account.hasPassword && <details><summary>Добавить вход по почте</summary><Credentials attach/></details>}
        {screen === "reviews" ? <Reviews key={cases.map(c=>c.id+c.revision).join()} cases={cases} account={account} loginStatus={loginStatus}
          edit={id => open("case",id,true)} add={() => open(profile ? "case" : "profile")} refresh={refresh}/>
        : screen === "moderation" && account?.moderator ? <Moderation owner={account.id}/>
        : screen === "cases" ? <>
          {cases.map(item => <button key={item.id} className="dev-case" disabled={busy} onClick={() => open("case", item.id)}>
            <span><strong>{item.details.title}</strong>{industries[item.details.industry]} · {tasks[item.details.task]}</span>
            <Status record={item} /><ChevronRight size={20} />
          </button>)}
          {!cases.length && <div className="dev-empty"><h2>Покажите первый проект</h2>
            <p>{profile ? "Опишите свой вклад и приложите ссылки на работу." : "Для добавления кейса сначала сохраните черновик профиля."}</p></div>}
          <button className="dev-btn" disabled={busy} onClick={() => open(profile ? "case" : "profile")}>
            {profile ? <><Plus />Добавить кейс</> : <>Заполнить профиль<ArrowRight /></>}
          </button>
        </> : form ? <>
          {record && record.status !== "draft" && <p className="dev-note">После сохранения {isProfile ? "профиль выйдет из подбора" : "кейс потеряет подтверждение"}. Потребуется повторная проверка.</p>}
          {isProfile ? <ProfileEditor {...editorProps} initial={profile?.details} save={saveProfile} />
            : <CaseEditor {...editorProps} initial={current?.details} save={saveCase} />}
        </> : record && <>
          <Summary item={record} />
          <div className="dev-actions">
            {!isProfile && canSubmit && !demo ? <button className="dev-btn" onClick={() => open("reviews")}>Подтвердить опыт</button> :
            <button disabled={busy} className={canSubmit ? "dev-btn" : "dev-link"} onClick={changeStatus}>
              {canSubmit ? <>{isProfile ? "Отправить профиль на модерацию" : "Отправить на проверку"} <ArrowRight /></> : record.status === "pending" ? "Отозвать с проверки" : isProfile ? "Снять с подбора" : "Вернуть в черновики"}
            </button>}
            {record.status !== "pending" && <button className="dev-link" disabled={busy} onClick={() => open(screen, caseId, true)}><Pencil size={16}/>Редактировать</button>}
          </div>
        </>}
      </div>
      <aside className="dev-aside">
        <div className="dev-cover" aria-hidden="true" />
        <div className="dev-guide">
          <ShieldCheck size={25} />
          <h2>{isProfile ? "Как попасть в подбор" : "Что проверяет Роса"}</h2>
          {isProfile ? <p>
            {profile?.status === "pending" && quickReview ? "В демонстрационном режиме проверка займёт 2–3 секунды." : profile?.status === "pending" ? "Профиль у модератора. Пока идёт проверка, можно добавить кейсы."
              : profile?.status === "published" ? "Ваш профиль участвует в подборе. Роса сравнивает навыки, стоимость и сроки с требованиями каждого проекта."
              : "Отправьте профиль на проверку. После публикации Роса сопоставит ваши навыки, стоимость и сроки с требованиями проекта."}
          </p> : <p>Модератор проверит ваш вклад по ссылкам. Для подтверждения результата приложите материалы с замерами.</p>}
          <p>Подтверждённый опыт даёт приоритет в подборе на похожие задачи.</p>
          {profile && <div className="dev-stat"><BadgeCheck size={19} /> Подтверждено кейсов <strong>{approved}</strong></div>}
          {isProfile && profile && !form && <button className="dev-link" disabled={busy} onClick={() => open("case")}>Добавить кейс <Plus size={18}/></button>}
        </div>
      </aside>
    </main>
  </div>;
}
