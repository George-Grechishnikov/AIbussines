import type { AnalysisInput } from "../shared/contracts";
import { metrics, type Contractor, type ProjectProfile } from "../shared/matching";
import { calculateCurrentMonthlyLabor, effectPerItem } from "./economics";

const format = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 });

function medianKpi(project: ProjectProfile, contractor: Contractor) {
  const values = contractor.cases.flatMap(item => {
    if (!item.verified || item.experienceVerified === false ||
        item.task !== project.task || item.industry !== project.industry ||
        item.result?.metric !== project.target.metric) return [];
    const value = item.result.percent;
    return Number.isFinite(value) && value >= 0 && value <= 100 ? [value] : [];
  }).sort((a, b) => a - b);
  if (!values.length) return;
  const middle = Math.floor(values.length / 2);
  const percent = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  return { percent, count: values.length };
}

export function contractorEconomics(
  input: AnalysisInput,
  project: ProjectProfile,
  strategy: "automation" | "ai",
  contractor: Contractor,
) {
  const { setupPrice, deliveryDays } = contractor;
  if (setupPrice === null || !Number.isFinite(setupPrice) || setupPrice < 0) {
    throw new Error("Для расчёта нужна цена внедрения.");
  }
  const plan = input[strategy];
  const kpi = medianKpi(project, contractor);
  const metric = project.target.metric;
  let timeReduction = plan.timeReduction;
  let applied = false;
  if (kpi && metric === "timeReduction") {
    timeReduction = kpi.percent / 100;
    applied = true;
  }

  // Доля автоматизации не определяет экономию времени. Для пробега и ошибок
  // нужны собственные исходные данные заказчика и стоимость единицы эффекта.
  let extra = 0;
  for (const effect of input.effects ?? []) {
    let level = effect[strategy];
    if (kpi && metric === "mileageReduction" && effect.kind === "distance") {
      level = effect.baseline * (1 - kpi.percent / 100);
      applied = true;
    }
    if (kpi && metric === "errorRate" && effect.kind === "errors") {
      level = kpi.percent / 100;
      applied = true;
    }
    extra += effectPerItem({ ...effect, [strategy]: level }, strategy) * input.monthlyVolume;
  }

  const labor = calculateCurrentMonthlyLabor(input) * input.realizationFactor * timeReduction;
  const netMonthly = labor + extra - plan.monthlyCost;
  const launch = (deliveryDays ?? 0) * 12 / 365;
  const firstYear = netMonthly * Math.max(0, 12 - launch);
  const netYear = firstYear - setupPrice;
  const maxSetupPrice = Math.floor(Math.max(0, firstYear) * 100) / 100;
  const paybackMonths = netMonthly > 0 ? launch + setupPrice / netMonthly : null;

  const source = kpi && applied
    ? `Медиана проверенных KPI по той же задаче и отрасли — «${metrics[metric].label}» ${format.format(kpi.percent)}% (кейсов — ${kpi.count}). Результат прошлого проекта не гарантирует повторения.`
    : kpi
      ? "Подтверждённый KPI нельзя перевести в деньги по имеющимся данным. Использован прогноз стратегии."
      : "Нет подтверждённого KPI по этой задаче и отрасли. Использован прогноз стратегии.";
  const timing = deliveryDays === null
    ? "Срок не указан. Для оценки принят немедленный запуск."
    : `До запуска — ${deliveryDays} дн. Доход и обслуживание учитываются после запуска.`;
  const basis = [source, timing, `Обслуживание по модели — ${format.format(plan.monthlyCost)} ₽/мес.`].join(" ");
  return { netYear, economics: { netMonthly, paybackMonths, maxSetupPrice, basis } };
}
