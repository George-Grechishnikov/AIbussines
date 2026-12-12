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
