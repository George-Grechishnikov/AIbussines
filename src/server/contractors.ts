import "server-only";
import type { Contractor, ContractorCase, Industry, Target, Task } from "../shared/matching";

// Все сведения вымышлены. verified имитирует результат проверки кейса в демо-каталоге.
function example(
  industry: Industry, task: Task, metric: Target["metric"], percent: number, verified = true,
): ContractorCase {
  return { industry, task, result: { metric, percent }, verified };
}

export const demoContractors: Contractor[] = [
  {
    id: "demo-field", name: "Демо · АгроОптика", format: "studio",
    strategies: ["ai"], tasks: ["inspection"], skills: ["vision", "ml"],
    integrations: ["cameras", "1C"], availablePeople: 5, setupPrice: 1_750_000,
    deliveryDays: 70, support: true, completed: 20, onTime: 18, successful: 19,
    cases: [
      example("agriculture", "inspection", "defectRecall", 96),
      example("agriculture", "inspection", "defectRecall", 98),
      example("agriculture", "inspection", "defectRecall", 95),
    ],
  },
  {
    id: "demo-sort", name: "Демо · Линия сортировки", format: "studio",
    strategies: ["ai", "automation"], tasks: ["inspection"], skills: ["vision", "ml"],
    integrations: ["cameras", "ERP"], availablePeople: 4, setupPrice: 1_300_000,
    deliveryDays: 85, support: true, completed: 12, onTime: 9, successful: 11,
    cases: [
      example("agriculture", "inspection", "defectRecall", 91),
      example("agriculture", "inspection", "defectRecall", 99, false),
    ],
  },
  {
    id: "demo-factory", name: "Демо · Контур фабрики", format: "integrator",
    strategies: ["ai", "automation"], tasks: ["inspection", "forecasting"], skills: ["vision", "ml"],
    integrations: ["cameras", "ERP", "1C"], availablePeople: 12, setupPrice: 1_900_000,
    deliveryDays: 90, support: true, completed: 40, onTime: 34, successful: 38,
    cases: [
      example("manufacturing", "inspection", "defectRecall", 98),
      example("manufacturing", "forecasting", "forecastError", 8),
    ],
  },
  {
    id: "demo-clinic", name: "Демо · МедПоток", format: "studio",
    strategies: ["automation", "ai"], tasks: ["documents", "requests", "inspection"],
    skills: ["ocr", "vision", "crm"], integrations: ["cameras", "CRM", "1C"],
    availablePeople: 6, setupPrice: 120_000, deliveryDays: 45, support: true,
    completed: 30, onTime: 27, successful: 29,
    cases: [
      example("medicine", "documents", "errorRate", 1),
      example("medicine", "requests", "automationRate", 85),
      example("medicine", "inspection", "defectRecall", 99),
    ],
  },
  {
    id: "demo-solo", name: "Демо · Специалист по сортировке", format: "individual",
    strategies: ["ai"], tasks: ["inspection"], skills: ["vision"], integrations: ["cameras"],
    availablePeople: 1, setupPrice: 400_000, deliveryDays: 80, support: true,
    completed: 8, onTime: 8, successful: 8,
    cases: [example("agriculture", "inspection", "defectRecall", 97)],
  },
  {
    id: "demo-route", name: "Демо · Маршрут", format: "team",
    strategies: ["ai", "automation"], tasks: ["routing", "documents"], skills: ["optimization", "ocr"],
    integrations: ["ERP", "1C"], availablePeople: 4, setupPrice: 100_000,
    deliveryDays: 40, support: true, completed: 15, onTime: 12, successful: 13,
    cases: [
      example("logistics", "routing", "mileageReduction", 12),
      example("logistics", "documents", "automationRate", 82),
    ],
  },
  {
    id: "demo-shop", name: "Демо · Витрина", format: "team",
    strategies: ["automation", "ai"], tasks: ["requests", "forecasting"], skills: ["crm", "ml"],
    integrations: ["CRM", "1C"], availablePeople: 3, setupPrice: 60_000,
    deliveryDays: 20, support: true, completed: 25, onTime: 22, successful: 23,
    cases: [
      example("retail", "forecasting", "forecastError", 11),
      example("ecommerce", "requests", "timeReduction", 52),
      example("retail", "requests", "automationRate", 74),
    ],
  },
];
