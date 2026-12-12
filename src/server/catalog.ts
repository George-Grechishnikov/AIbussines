import "server-only";
import type { Solution } from "@/shared/contracts";

const CATALOG = [
  { strategy: "automation", id: "demo-routing", title: "Демо: маршрутизация заявок", description: "Условный шаблон правил распределения и уведомлений." },
  { strategy: "automation", id: "demo-crm", title: "Демо: форма → CRM", description: "Условная интеграция формы заявки, очереди и CRM." },
  { strategy: "automation", id: "demo-status", title: "Демо: контроль статусов", description: "Условный шаблон статусов, напоминаний и отчёта по заявкам." },
  { strategy: "ai", id: "demo-classifier", title: "Демо: классификация заявок", description: "Условный ИИ-классификатор с передачей спорных случаев сотруднику." },
  { strategy: "ai", id: "demo-drafts", title: "Демо: черновики ответов", description: "Условный помощник подготовки ответов с обязательной проверкой человеком." },
  { strategy: "ai", id: "demo-extraction", title: "Демо: извлечение данных", description: "Условный шаблон заполнения карточек заявок из текста." },
] as const;
export function selectSolutions(strategy: "automation" | "ai", process: string): Solution[] {
  // Only the single supported demo process. No invented industry-specific matching.
  if (!/заяв[коч]|обращени|лид/iu.test(process)) return [];
  return CATALOG.filter(item => item.strategy === strategy).slice(0, 3).map(item => ({
    id: item.id, title: item.title, description: `${item.description} Демонстрационные данные, не предложение реального исполнителя.`,
    reason: `Соответствует стратегии «${strategy === "ai" ? "ИИ" : "Обычная автоматизация"}» для обработки входящих заявок. Требуется проверка на пилоте.`, demo: true,
  }));
}
