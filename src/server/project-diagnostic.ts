import type { ChatResponse } from "@/shared/contracts";
import { metrics, taskMetrics, type ProjectProfile } from "@/shared/matching";
import { projectProfileSchema } from "./schemas";

const questions = {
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

export function withProject(
  response: ChatResponse,
  previous?: Partial<ProjectProfile>,
  patch?: Partial<ProjectProfile>,
): ChatResponse {
  if (!previous) return response;
  const projectDraft = { ...previous, ...patch };
  if (patch?.task && previous.task && previous.task !== patch.task && !patch.target) {
    delete projectDraft.target;
  }
  const { task, target } = projectDraft;
  if (task && target && !taskMetrics[task].includes(target.metric)) delete projectDraft.target;

  const keys = Object.keys(questions) as (keyof ProjectProfile)[];
  const projectMissing = keys.filter(key => projectDraft[key] === undefined);
  const result: ChatResponse = { ...response, projectDraft, projectMissing };
  if (!projectMissing.length) result.project = projectProfileSchema.parse(projectDraft);

  if (!response.missing.length) {
    const next = projectMissing[0];
    let reply = questions[next] ?? "Проверьте карточку процесса и требования к исполнителю перед расчётом.";
    if (next === "target" && task) {
      const options = taskMetrics[task].map(metric => metrics[metric].label);
      reply += ` Для этой задачи подходят показатели «${options.join("», «")}».`;
    }
    result.reply = response.mode === "guided" ? `Режим анкеты. ${reply}` : reply;
  }
  return result;
}

export function supportedRequirements(
  patch: Partial<ProjectProfile> | undefined,
  evidence: Record<string, string> | undefined,
  message: string,
): Partial<ProjectProfile> {
  const text = message.toLowerCase();
  const entries = Object.entries(patch ?? {}).filter(([key]) => {
    // Эти две категории модель определяет по смыслу. Ограничения требуют цитату.
    if (key === "industry" || key === "task") return true;
    const quote = evidence?.[key]?.trim().toLowerCase();
    return quote && text.includes(quote);
  });
  return Object.fromEntries(entries);
}
