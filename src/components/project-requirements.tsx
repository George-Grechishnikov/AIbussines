'use client';

import { useState } from 'react';
import { formats, industries, metrics, taskMetrics, tasks, type ProjectProfile, type Target } from '@/shared/matching';
import { PROJECT_LABELS, projectMissingFields } from '@/shared/project-fields';

function TargetEditor({ value, task, change }: {
  value: Target | undefined; task: ProjectProfile['task'] | undefined; change: (target: Target | undefined) => void;
}) {
  const [localMetric, setMetric] = useState(value?.metric ?? '');
  const [localPercent, setPercent] = useState(value ? String(value.percent) : '');
  const metric = value?.metric ?? localMetric;
  const percent = value && value.percent !== Number(localPercent) ? String(value.percent) : localPercent;
  function update(nextMetric: string, nextPercent: string) {
    setMetric(nextMetric as Target['metric']); setPercent(nextPercent);
    if (nextMetric && nextPercent !== '' && Number.isFinite(Number(nextPercent)) && Number(nextPercent) >= 0 && Number(nextPercent) <= 100) {
      change({ metric: nextMetric as Target['metric'], percent: Number(nextPercent) });
    } else if (value) change(undefined);
  }
  return <div className="field-grid">
    <label className="field">Показатель<select value={metric} onChange={event => update(event.target.value, percent)}>
      <option value="">Не уточнён</option>
      {(task ? taskMetrics[task] : Object.keys(metrics) as Target['metric'][]).map(key => <option key={key} value={key}>{metrics[key].label}</option>)}
    </select></label>
    <label className="field">Цель, %<input type="number" min={0} max={100} step="any" value={percent} onChange={event => update(metric, event.target.value)} placeholder="Уточните целевой процент" /></label>
  </div>;
}

function RequirementList({ value, label, placeholder, change }: { value: string[] | undefined; label: string; placeholder: string; change: (value: string[] | undefined) => void }) {
  const [text, setText] = useState(value?.join(', ') ?? '');
  function parse(raw: string) {
    const items = raw.split(',').map(item => item.trim()).filter(Boolean);
    return items.length ? [...new Map(items.map(item => [item.toLowerCase(), item])).values()] : undefined;
  }
  const displayed = JSON.stringify(parse(text)) === JSON.stringify(value) ? text : value?.join(', ') ?? '';
  return <label className="field">{label}<input maxLength={1200} value={displayed} placeholder={placeholder} onChange={event => {
    setText(event.target.value);
    change(parse(event.target.value));
  }} /></label>;
}

export function ProjectRequirements({ enabled, value, enable, change }: {
  enabled: boolean; value: Partial<ProjectProfile>; enable: (enabled: boolean) => void; change: (value: Partial<ProjectProfile>) => void;
}) {
  function patch<K extends keyof ProjectProfile>(key: K, next: ProjectProfile[K] | undefined) {
    const updated = { ...value };
    if (next === undefined) delete updated[key];
    else Object.assign(updated, { [key]: next });
    if (key === 'task' && next !== value.task) delete updated.target;
    change(updated);
  }
  const missing = projectMissingFields(value);
  const total = Object.keys(PROJECT_LABELS).length;
  return <section className="project-requirements" aria-labelledby="requirements-title">
    <h3 id="requirements-title">Требования к исполнителю</h3>
    <label className="choice-field"><input type="checkbox" checked={enabled} onChange={event => enable(event.target.checked)} />Подобрать демонстрационных исполнителей по моим требованиям</label>
    {enabled && <div className="requirements-fields">
      <p className="muted">Заполните вручную или обсудите в интервью. Неизвестные требования не подставляются автоматически. Каталог демонстрационный.</p>
      <div className="profile-progress">Заполнено {total - missing.length} из {total}<progress aria-label="Требования" max={total} value={total - missing.length} /></div>
      <h4>Задача и цель</h4>
      <div className="field-grid">
        <label className="field">Отрасль<select value={value.industry ?? ''} onChange={event => patch('industry', event.target.value as ProjectProfile['industry'] || undefined)}>
          <option value="">Не уточнена</option>{Object.entries(industries).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></label>
        <label className="field">Задача<select value={value.task ?? ''} onChange={event => patch('task', event.target.value as ProjectProfile['task'] || undefined)}>
          <option value="">Не уточнена</option>{Object.entries(tasks).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></label>
      </div>
      <TargetEditor key={value.task} value={value.target} task={value.task} change={target => patch('target', target)} />
      <h4>Компетенции и формат работы</h4>
      {(['requiredSkills', 'requiredIntegrations'] as const).map(key => <div key={key}>
        <RequirementList value={value[key]} label={PROJECT_LABELS[key]} placeholder={key === 'requiredSkills' ? 'Например, vision, ocr' : 'Например, cameras, 1C'} change={items => patch(key, items)} />
        <button type="button" className="text-button" onClick={() => patch(key, [])}>Обязательных требований нет</button>
        {value[key]?.length === 0 && <span className="muted"> — подтверждено</span>}
      </div>)}
      <fieldset className="strategy-assumptions"><legend>Допустимые форматы</legend>
        {Object.entries(formats).map(([key, title]) => <label className="choice-field" key={key}><input type="checkbox" checked={value.allowedFormats?.includes(key as ProjectProfile['allowedFormats'][number]) ?? false}
          onChange={event => patch('allowedFormats', event.target.checked ? [...(value.allowedFormats ?? []), key as ProjectProfile['allowedFormats'][number]] : value.allowedFormats?.filter(item => item !== key) ?? [])} />{title}</label>)}
        <button type="button" className="text-button" onClick={() => patch('allowedFormats', [])}>Подойдёт любой формат</button>
        {value.allowedFormats?.length === 0 && <span className="muted"> — подтверждено</span>}
      </fieldset>
      <h4>Масштаб и сроки</h4>
      <div className="field-grid">
        {(['minTeamSize', 'sites', 'deadlineDays'] as const).map(key => <label className="field" key={key}>{PROJECT_LABELS[key]}
          <input type="number" min={1} step={1} value={value[key] ?? ''} onChange={event => patch(key, event.target.value === '' ? undefined : event.target.valueAsNumber)} />
        </label>)}
        <label className="field">Сложность данных<select value={value.dataComplexity ?? ''} onChange={event => patch('dataComplexity', event.target.value as ProjectProfile['dataComplexity'] || undefined)}>
          <option value="">Не уточнена</option><option value="low">Низкая</option><option value="medium">Средняя</option><option value="high">Высокая</option>
        </select></label>
      </div>
      <button type="button" className="text-button" onClick={() => patch('deadlineDays', null)}>Срок не ограничен</button>
      {value.deadlineDays === null && <span className="muted"> — подтверждено</span>}
      <h4>Опыт и поддержка</h4>
      {(['requireIndustryExperience', 'requireProvenTarget', 'requireSupport', 'critical'] as const).map(key => <label className="readiness-field" key={key}><span>{PROJECT_LABELS[key]}</span>
        <select value={value[key] === undefined ? '' : String(value[key])} onChange={event => patch(key, event.target.value === '' ? undefined : event.target.value === 'true')}>
          <option value="">Не уточнено</option><option value="true">Да</option><option value="false">Нет</option>
        </select></label>)}
      <p role="status" className="muted">{missing.length ? `Осталось уточнить: ${missing.map(key => PROJECT_LABELS[key]).join(', ')}.` : 'Требования заполнены. Нажатие «Подтвердить факты и требования» подтвердит карточку и этот профиль.'}</p>
    </div>}
  </section>;
}
