"use client";
import { useState, useEffect, useCallback, type FormEvent } from "react";
import type { CaseRecord, ProfileRecord } from "@/shared/marketplace";
import type { ReviewList } from "@/shared/reviews";
import { send, RequestError } from "./request";
import { industries, tasks, metrics, formats } from "@/shared/matching";

const payment = { paid:"Оплачено", failed:"Ошибка оплаты", cancelled:"Платёж отменён", pending:"Ожидает оплаты" };
function useRequest() {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const run = useCallback(async (action:()=>Promise<void>) => {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (e) { setError(e instanceof RequestError ? e.message : "Нет ответа от сервера. Повторите попытку."); }
    finally { setBusy(false); }
  },[]);
  return {busy,run,alert:error && <p role="alert" className="dev-alert">{error} <a href="/developer">Перечитать данные</a></p>};
}

export function Reviews({cases,account,edit,add,refresh,loginStatus}:{
  cases:CaseRecord[]; account:{github:boolean;login:string|null}|null; edit:(id:string)=>void;
  add:()=>void; refresh:()=>void; loginStatus?:string;
}) {
  const [data,setData] = useState<ReviewList>();
  const {busy,run,alert} = useRequest();
  const path = "marketplace/reviews";
  const enabled = !!account;
  useEffect(()=>{
    if (!enabled) return;
    const frame = requestAnimationFrame(()=>void run(async()=>setData(await send<ReviewList>(path,"GET"))));
    return ()=>cancelAnimationFrame(frame);
  },[enabled,run]);
  function submit(item:CaseRecord, outcome?: "paid"|"cancelled"|"failed") {
    const {id,revision} = item;
    const review = data?.reviews.find(entry=>entry.caseId===id);
    void run(async()=>{
      if (review?.paymentStatus==="paid") {
        await send("marketplace/cases","PATCH",{id,revision,action:"submit"});
        refresh();
      } else if (outcome && review) {
        await send(path,"PATCH",{id,revision,paymentId:review.paymentId,outcome});
        if (outcome==="paid") refresh();
      } else await send(path,"POST",{id,revision});
      setData(await send<ReviewList>(path,"GET"));
    });
  }
  return <section className="review-list">
    <p>Профиль участвует в подборе бесплатно. Оплата покрывает проверку материалов. Значок появится после подтверждения опыта.</p>
    {loginStatus && <p role="status">{loginStatus==="conflict"?"GitHub уже связан с другим аккаунтом.":loginStatus==="cancelled"?"Привязка отменена.":"Не удалось подключить GitHub."}</p>}
    {account?.login ? <p>GitHub подключён · @{account.login}</p> : account?.github ?
      <a className="dev-link" href="/api/auth/github?link=1&returnTo=/developer">Подключить GitHub</a> :
      <p>Для ручной проверки подойдёт публичная ссылка на портфолио, отзыв или разрешённые материалы проекта.</p>}
    {alert}
    {data?.testMode && <p className="dev-note">Тестовая оплата · деньги не списываются. Проверка одного кейса — {data.amountMinor/100} ₽.</p>}
    {data && !data.testMode && <p>Оплата новых заявок пока недоступна.</p>}
    {!cases.length && <button className="dev-btn" onClick={add}>Добавить кейс</button>}
    {cases.map(item=>{
      const review = data?.reviews.find(entry=>entry.caseId===item.id);
      const waiting = review?.paymentStatus==="pending" && review.reviewRevision===item.revision;
      return <article className="review-card" key={item.id}>
        <h2>{item.details.title}</h2><p>{industries[item.details.industry]} · {tasks[item.details.task]}</p>
        {review && <p>{payment[review.paymentStatus]} · {review.amountMinor/100} ₽</p>}
        {item.reviewNote && <p>Комментарий модератора · {item.reviewNote}</p>}
        {item.status==="approved" ? <strong>{item.experienceVerified ? "Опыт подтверждён" : "Опыт не подтверждён"}{item.kpiVerified && " · KPI подтверждён"}</strong> :
          item.status==="pending" ? <strong>На проверке у модератора</strong> :
          item.status==="rejected" ? <button className="dev-btn" onClick={()=>edit(item.id)}>Исправить кейс</button> :
          !account ? <p>Проверка доступна после регистрации.</p> :
          review?.paymentStatus==="paid" ? <button className="dev-btn" disabled={busy} onClick={()=>submit(item)}>Отправить без повторной оплаты</button> :
          data?.testMode && (waiting ? <div className="dev-actions">
            <button disabled={busy} className="dev-btn" onClick={()=>submit(item,"paid")}>Оплатить тестово</button>
            <button disabled={busy} onClick={()=>submit(item,"cancelled")}>Отменить платёж</button>
            <button disabled={busy} onClick={()=>submit(item,"failed")}>Имитировать ошибку</button>
          </div> : <button disabled={busy} className="dev-btn" onClick={()=>submit(item)}>Создать заявку</button>)}
      </article>;
    })}
  </section>;
}

type Queue = {profiles:ProfileRecord[];cases:(CaseRecord & {profileId:string})[]};
type Evidence = {accountMatches:boolean; accountLogin:string|null; merged:boolean|null};
export function Moderation({owner}:{owner:string}) {
  const [queue,setQueue] = useState<Queue>();
  const [cases,setCases] = useState(false);
  const [facts,setFacts] = useState<Record<string,Evidence>>({});
  const {busy,run,alert} = useRequest();
  const path = "marketplace/moderation";
  async function load(){ setQueue(await send<Queue>(path,"GET")); }
  useEffect(()=>{
    const frame = requestAnimationFrame(()=>void run(load));
    return ()=>cancelAnimationFrame(frame);
  },[run]);
  const items = (cases ? queue?.cases : queue?.profiles)?.filter(item=>("profileId" in item ? item.profileId : item.id)!==owner);
  function decide(event:FormEvent<HTMLFormElement>,item:ProfileRecord|CaseRecord) {
    event.preventDefault();
    const values = new FormData(event.currentTarget,(event.nativeEvent as SubmitEvent).submitter);
    const approve = values.get("decision")==="yes";
    const note = String(values.get("note")??"").trim() || undefined;
    const decision = {id:item.id,revision:item.revision,approve,note};
    void run(async()=>{
      await send(path,"POST","experienceVerified" in item ? {...decision,kind:"case",
        experienceVerified:approve && values.has("experience"),kpiVerified:approve && values.has("kpi")} : {...decision,kind:"profile"});
      await load();
    });
  }
  return <section className="review-list">
    <div className="dev-actions"><button aria-pressed={!cases} onClick={()=>setCases(false)}>Профили</button>
    <button aria-pressed={cases} onClick={()=>setCases(true)}>Кейсы</button>
    <button disabled={busy} onClick={()=>void run(load)}>Обновить очередь</button></div>
    {alert}
    {items?.length===0 && <p>Нет заявок для проверки.</p>}
    {items?.map(item=>{
      const info=item.details;
      return <form key={item.id+item.revision} className="review-card" onSubmit={event=>decide(event,item)}>
        {"title" in info ? <>
          <h2>{info.title}</h2><p>{industries[info.industry]} · {tasks[info.task]}</p><p>{info.contribution}</p>
          {info.evidenceUrls.map((url,index)=>{
            const key=item.id+":"+item.revision+":"+index;
            const fact=facts[key];
            return <div key={key}><a target="_blank" rel="noreferrer" href={url}>{url}</a>
              {new URL(url).hostname==="github.com" && <button type="button" className="dev-link" disabled={busy} onClick={()=>void run(async()=>{
                const result=await send<Evidence>(path+"/github","POST",{caseId:item.id,linkIndex:index});
                setFacts(prev=>({...prev,[key]:result}));
              })}>Сверить GitHub</button>}
              {fact && <p>{fact.accountLogin} · {fact.accountMatches?"Аккаунт совпадает":"Совпадение не подтверждено"} {fact.merged===null?"":fact.merged?"· PR принят":"· PR не объединён"}</p>}
            </div>;
          })}
          <label><input type="checkbox" name="experience"/> Подтверждаю вклад исполнителя</label>
          {info.result && <label><input type="checkbox" name="kpi"/> Подтверждаю KPI · {metrics[info.result.metric].label} {info.result.percent}%</label>}
        </> : <>
          <h2>{info.name}</h2><p>{info.summary}</p><p>{formats[info.format]} · {info.availablePeople} чел. · {info.deliveryDays} дн. · {info.setupPrice} ₽</p>
          <p>{info.tasks.map(task=>tasks[task]).join(", ")}</p><p>{[...info.skills,...info.integrations].join(", ")}</p>
          {info.contactUrl && <a target="_blank" rel="noreferrer" href={info.contactUrl}>{info.contactUrl}</a>}
        </>}
        <textarea name="note" aria-label="Комментарий" placeholder="Для возврата на доработку укажите причину" maxLength={500}/>
        <div className="dev-actions"><button className="dev-btn" disabled={busy} name="decision" value="yes">Одобрить</button>
        <button disabled={busy} name="decision" value="no">Запросить правки</button></div>
      </form>;
    })}
  </section>;
}
