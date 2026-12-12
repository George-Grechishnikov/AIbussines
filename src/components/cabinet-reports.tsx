import { useState } from 'react';
import { ArrowUpRight, FileText } from 'lucide-react';
import type { Company, SavedReport } from '@/shared/workspace';
import type { PassportResponse } from '@/shared/contracts';
import { openChat } from '@/lib/client/cabinet';
import { requestPassport } from '@/lib/client/api';
import { recommendationTitles, rubles, strategyTitles } from '@/lib/client/diagnostic';
import { ProjectPassport } from './project-passport';
import { MoneyChart } from './analysis-report';

const date = new Intl.DateTimeFormat('ru-RU', {day:'numeric', month:'short', year:'numeric'});
const scenarios = { conservative: 'Осторожный', base: 'Базовый', optimistic: 'Оптимистичный' };
function effect(report: SavedReport) {
  const selected = report.result.variants.find(item => item.strategy === report.result.recommendation);
  return selected ? rubles.format(selected.base.netYear) : 'Нет прогноза';
}

export function CabinetReports({ accountId, company, savedId }: {accountId:string; company:Company; savedId?:string}) {
  const [selected, select] = useState(savedId);
  const [scenario, setScenario] = useState<keyof typeof scenarios>('base');
  const [passport, setPassport] = useState<PassportResponse | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const reports = company.reports;
  const current = reports.find(item => item.id === selected) ?? reports[0];
  const latest = reports.filter((item,index) => reports.findIndex(r => r.processId === item.processId) === index);
  if (!current) return <section className="cab-card">
    <h2>Начните с одного процесса</h2>
    <p>Расскажите, где команда теряет время. Роса сравнит текущую работу, автоматизацию и ИИ.</p>
    <button className="button button-primary" onClick={() => openChat(accountId,company)}>Начать диагностику <ArrowUpRight size={17}/></button>
  </section>;
  const versions = reports.filter(item => item.processId === current.processId);
  const {input, result, project} = current;
  async function showPassport() {
    setPending(true);
    setError('');
    try { setPassport(await requestPassport({input, project}, AbortSignal.timeout(15000))); }
    catch { setError('Не удалось подготовить паспорт. Повторите попытку.'); }
    finally { setPending(false); }
  }
  if (passport || pending || error) return <ProjectPassport session={{ companyName: company.name }} report={current} data={passport} pending={pending} error={error}
    back={() => {setError(''); setPassport(null);}} retry={showPassport}/>;
  return <div className="cab-grid">
    <section className="cab-card">
      <h2>Процессы · {latest.length}</h2>
      {latest.map(item => <button key={item.id} className="cab-process" aria-pressed={current.processId === item.processId}
        onClick={() => select(item.id)}>
        <strong>{item.input.process}</strong>
        <span>{strategyTitles[item.result.recommendation]} · {date.format(new Date(item.createdAt))}</span>
      </button>)}
    </section>
    <section className="cab-card">
      <div className="cab-row"><h2>{input.process}</h2><select aria-label="Версия расчёта" value={current.id} onChange={event => select(event.target.value)}>
        {versions.map(item => <option value={item.id} key={item.id}>Версия {item.version} · {date.format(new Date(item.createdAt))}</option>)}
      </select></div>
      <div className="cab-result">
        <small>Рекомендация по базовому сценарию</small>
        <h3>{recommendationTitles[result.recommendation]}</h3>
        <div className="cab-row"><div>Прогноз за первый год<strong>{effect(current)}</strong></div>
        <div>Готовность<strong>{result.readinessScore} / 100</strong></div></div>
      </div>
      {result.reasons.map((reason,index) => <p key={index}>{reason}</p>)}
      <h3>Чистый эффект за первый год</h3>
      <div className="cab-tabs">{(Object.keys(scenarios) as (keyof typeof scenarios)[]).map(key =>
        <button key={key} aria-pressed={scenario===key} onClick={() => setScenario(key)}>{scenarios[key]}</button>)}</div>
      <MoneyChart data={result.variants.map(item => ({strategy:item.strategy, name:strategyTitles[item.strategy], year:item[scenario].netYear}))}/>
      {result.variants.map(item => <div className="cab-row" key={item.strategy}><span>{strategyTitles[item.strategy]}</span>
        <strong>{rubles.format(item[scenario].netYear)}</strong></div>)}
      <details><summary>Показатели и история расчётов</summary>
        <p>Объём за месяц — {input.monthlyVolume}. Время — {input.minutesPerItem} мин. Час работы — {rubles.format(input.hourlyCost)}. Бюджет — {rubles.format(input.budget)}.</p>
        {versions.map(item => <button key={item.id} className="cab-process" aria-pressed={current.id===item.id} onClick={() => select(item.id)}>
          Версия {item.version} · {item.input.monthlyVolume} операций · {effect(item)}
        </button>)}
        <small>Версия правил ядра {result.rulesVersion}</small>
      </details>
      <div className="cab-row">
        {company.role !== 'viewer' && <button className="button button-primary" onClick={() => openChat(accountId,company,current)}>Продолжить в чате</button>}
        <button className="button button-outline" onClick={showPassport}><FileText size={16}/>Паспорт проекта</button>
      </div>
    </section>
  </div>;
}
