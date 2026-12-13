import { breakEven } from '@/core/break-even';
import type { Report } from './diagnostic';
import { formats, industries, metrics, taskMetrics, tasks, type ProjectProfile } from '@/shared/matching';
import { projectQuestions } from '@/shared/project-fields';
import { projectDraftSchema } from '@/shared/project-schema';

const yesNo = { Да: true, Нет: false };

// Предлагаем только сопоставимые KPI. Доля пропущенного брака не равна полноте обнаружения.
function forecastTarget(task: ProjectProfile['task'], report?: Report | null) {
  const strategy = report?.result.recommendation;
  if (!report || (strategy !== 'ai' && strategy !== 'automation')) return;
  for (const effect of report.input.effects ?? []) {
    if (effect.kind === 'errors' && taskMetrics[task].includes('errorRate')) {
      return { metric: 'errorRate', percent: Number((effect[strategy] * 100).toFixed(4)) } as const;
    }
    if (effect.kind === 'distance' && task === 'routing' && effect.baseline > effect[strategy]) {
      const percent = 100 * (effect.baseline - effect[strategy]) / effect.baseline;
      return { metric: 'mileageReduction', percent: Number(percent.toFixed(4)) } as const;
    }
  }
}

export function projectStep(project: Partial<ProjectProfile>, report?: Report | null) {
  const keys = Object.keys(projectQuestions) as (keyof ProjectProfile)[];
  const key = keys.find(key => project[key] === undefined);
  if (!key) return;
  const options = new Map<string, unknown>();
  function add(dictionary: Record<string, string>, multiple = false) {
    for (const [value, label] of Object.entries(dictionary)) options.set(label, multiple ? [value] : value);
  }
  switch (key) {
    case 'industry': add(industries); break;
    case 'task': add(tasks); break;
    case 'target':
      if (project.task) for (const metric of taskMetrics[project.task]) {
        options.set(metrics[metric].label, metric);
      }
      break;
    case 'allowedFormats': add(formats, true); options.set('Любой формат', []); break;
    case 'dataComplexity': add({ low: 'Низкая', medium: 'Средняя', high: 'Высокая' }); break;
    case 'requiredSkills':
    case 'requiredIntegrations': options.set('Нет обязательных', []); break;
    case 'deadlineDays': options.set('Без срока', null); break;
    case 'minTeamSize':
    case 'sites': for (const n of [1, 2, 5]) options.set(String(n), n); break;
    default: for (const [label, value] of Object.entries(yesNo)) options.set(label, value);
  }
  const forecast = key === 'target' && project.task ? forecastTarget(project.task, report) : undefined;
  const suggestion = forecast ? metrics[forecast.metric].label + ' ' + forecast.percent + '%' : undefined;
  const strategy = report?.result.recommendation;
  const minimum = key === 'target' && report && (strategy === 'automation' || strategy === 'ai')
    ? breakEven(report.input, strategy).timePercent : null;
  const threshold = minimum ? metrics.timeReduction.label + ' ' + minimum + '%' : undefined;
  const prompt = suggestion
    ? 'В расчёте для выбранного варианта прогнозируется «' + suggestion + '». Взять этот ориентир для подбора или указать другую цель?'
    : projectQuestions[key] + (key === 'target' ? ' Выберите метрику и допишите процент.' : '');
  const question = threshold
    ? 'Для окупаемости за год при остальных базовых допущениях достаточно сократить время на ' + minimum + '%. Можно выбрать этот порог или задать другую цель.' + (suggestion ? ' Прогноз по другому показателю — «' + suggestion + '».' : '')
    : prompt;
  function answer(text: string) {
    const label = [...options.keys()].find(item => item.toLowerCase() === text.toLowerCase());
    let value = label ? options.get(label) : undefined;
    if (key === 'target') {
      const match = /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*%?$/.exec(text);
      if (match) value = { metric: options.get(match[1]), percent: Number(match[2].replace(',', '.')) };
    } else if (value === undefined && (key === 'requiredSkills' || key === 'requiredIntegrations')) {
      value = text.split(/[,;]/).map(item => item.trim());
    } else if (value === undefined && /^\d+$/.test(text)) value = Number(text);
    if (value === undefined) return;
    const parsed = projectDraftSchema.safeParse({ ...project, [key!]: value });
    if (parsed.success) return parsed.data;
  }
  const choices = [...options.keys()];
  if (suggestion) choices.unshift(suggestion);
  if (threshold) choices.unshift(threshold);
  return { key, question, choices, answer, suggestion, threshold };
}
