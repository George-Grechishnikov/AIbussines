export const industries = {
  agriculture: "Сельское хозяйство",
  medicine: "Медицина",
  manufacturing: "Производство",
  logistics: "Логистика",
  retail: "Розничная торговля",
  ecommerce: "Электронная коммерция",
  construction: "Строительство",
  finance: "Финансы",
  education: "Образование",
  hospitality: "Общественное питание",
  realEstate: "Недвижимость",
  other: "Другая отрасль",
} as const;

export const tasks = {
  requests: "Обработка заявок",
  documents: "Обработка документов",
  inspection: "Контроль качества",
  forecasting: "Прогнозирование спроса",
  routing: "Планирование маршрутов",
} as const;

export const metrics = {
  automationRate: { label: "Доля автоматизированных операций", higherIsBetter: true },
  defectRecall: { label: "Доля обнаруженных дефектов", higherIsBetter: true },
  errorRate: { label: "Доля ошибок", higherIsBetter: false },
  forecastError: { label: "Ошибка прогноза WAPE", higherIsBetter: false },
  mileageReduction: { label: "Сокращение пробега", higherIsBetter: true },
  timeReduction: { label: "Сокращение времени", higherIsBetter: true },
} as const;

export const formats = {
  individual: "Специалист",
  team: "Команда",
  studio: "Студия",
  integrator: "Системный интегратор",
} as const;

export type Task = keyof typeof tasks;
export type Industry = keyof typeof industries;
export type Format = keyof typeof formats;
export type Target = { metric: keyof typeof metrics; percent: number };

export type ProjectProfile = {
  industry: Industry;
  task: Task;
  target: Target;
  requiredSkills: string[];
  requiredIntegrations: string[];
  requireProvenTarget?: boolean;
  requireIndustryExperience: boolean;
  requireSupport: boolean;
  allowedFormats: Format[];
  minTeamSize: number;
  deadlineDays: number | null;
  dataComplexity: "low" | "medium" | "high";
  critical: boolean;
  sites: number;
};

export type ContractorCase = {
  industry: Industry;
  task: Task;
  result: Target | null;
  /** Verification of the measured KPI. */
  verified: boolean;
  /** Legacy demo cases use verified for both signals. */
  experienceVerified?: boolean;
};

export type Contractor = {
  id: string;
  name: string;
  format: Format;
  strategies: ("ai" | "automation")[];
  tasks: Task[];
  skills: string[];
  integrations: string[];
  availablePeople: number | null;
  setupPrice: number | null;
  deliveryDays: number | null;
  support: boolean | null;
  completed: number;
  onTime: number;
  successful: number;
  cases: ContractorCase[];
};

export type MatchVerification = "verified_relevant" | "self_reported";

export type ContractorRanking = {
  complexity: number;
  suggestedFormat: Format;
  matches: {
    id: string;
    name: string;
    format: Format;
    score: number;
    netYear: number;
    economics?: {
      netMonthly: number;
      paybackMonths: number | null;
      maxSetupPrice: number;
      basis: string;
    };
    setupPrice: number;
    deliveryDays: number | null;
    verifiedCases: number;
    relevantCases: number;
    verification?: MatchVerification;
    reasons: string[];
  }[];
  excluded: { id: string; reasons: string[] }[];
};

export type MatchingResult = ContractorRanking & { demo: true };

export const taskMetrics: Record<Task, Target["metric"][]> = {
  requests: ["automationRate", "timeReduction", "errorRate"],
  documents: ["automationRate", "timeReduction", "errorRate"],
  inspection: ["defectRecall", "errorRate", "timeReduction"],
  forecasting: ["forecastError", "timeReduction"],
  routing: ["mileageReduction", "timeReduction"],
};
