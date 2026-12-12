import { formats, industries, metrics, taskMetrics, tasks, type ProjectProfile } from '@/shared/matching';
import { projectQuestions } from '@/shared/project-fields';
import { projectDraftSchema } from '@/shared/project-schema';

const yesNo = { Да: true, Нет: false };

export function projectStep(project: Partial<ProjectProfile>) {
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
  const question = projectQuestions[key] + (key === 'target' ? ' Выберите метрику и допишите процент.' : '');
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
  return { key, question, choices: [...options.keys()], answer };
}
