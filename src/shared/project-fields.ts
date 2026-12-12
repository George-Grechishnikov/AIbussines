import type { ProjectProfile } from './matching';
import { projectFields } from './project-schema';

export const PROJECT_LABELS = {
  industry: 'Отрасль', task: 'Задача', target: 'Целевой показатель',
  requiredSkills: 'Обязательные компетенции', requiredIntegrations: 'Обязательные интеграции',
  requireIndustryExperience: 'Обязателен опыт в отрасли', requireProvenTarget: 'Нужен подтверждённый результат по KPI',
  requireSupport: 'Нужна поддержка', allowedFormats: 'Допустимый формат исполнителя',
  minTeamSize: 'Минимум специалистов', deadlineDays: 'Срок, дней', dataComplexity: 'Сложность данных',
  critical: 'Остановка процесса критична', sites: 'Количество площадок',
} as const satisfies Record<keyof ProjectProfile, string>;

export function projectMissingFields(project: Partial<ProjectProfile>): (keyof ProjectProfile)[] {
  return (Object.keys(projectFields.shape) as (keyof ProjectProfile)[]).filter(key => project[key] === undefined);
}

export const projectQuestions = {
  industry: "В какой отрасли работает компания?",
  task: "Какую задачу должен решить исполнитель?",
  target: "Какой показатель и целевое значение в процентах вы хотите получить?",
  allowedFormats: "Нужен специалист, команда, студия, интегратор или подойдёт любой формат?",
  requireIndustryExperience: "Обязателен ли подтверждённый опыт в вашей отрасли?",
  requireProvenTarget: "Нужен ли пример проекта, где исполнитель уже достиг такого KPI?",
  requiredSkills: "Какие компетенции обязательны для решения этой задачи?",
  requiredIntegrations: "С какими системами или оборудованием нужно связать решение?",
  minTeamSize: "Сколько специалистов как минимум потребуется от исполнителя?",
  deadlineDays: "За сколько дней нужно закончить работу или срок свободный?",
  sites: "На скольких площадках планируется внедрение?",
  requireSupport: "Потребуется ли поддержка после внедрения?",
  critical: "Критична ли для бизнеса остановка этого процесса?",
  dataComplexity: "Как вы оцениваете сложность данных — низкая, средняя или высокая?",
} satisfies Record<keyof ProjectProfile, string>;
