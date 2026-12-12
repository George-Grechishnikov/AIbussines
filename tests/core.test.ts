import { describe, expect, it } from "vitest";
import { analyze } from "../src/core";
import { DEMO_INPUT } from "../src/shared/contracts";
import type { AnalysisInput, AnalysisResult, Strategy } from "../src/shared/contracts";

function findVariant(result: AnalysisResult, strategy: Strategy) {
  const variant = result.variants.find(variant => variant.strategy === strategy);
  if (!variant) {
    throw new Error(`В результате отсутствует вариант ${strategy}.`);
  }
  return variant;
}

describe("Контрольный пример", () => {
  it.each([
    { volume: 100, labor: 10_000, automation: -108_000, ai: -242_400, recommendation: "baseline" },
    { volume: 1_000, labor: 100_000, automation: 324_000, ai: 276_000, recommendation: "automation" },
    { volume: 2_000, labor: 200_000, automation: 804_000, ai: 852_000, recommendation: "ai" },
  ])("при $volume заявках рекомендует $recommendation", sample => {
    const result = analyze({ ...DEMO_INPUT, monthlyVolume: sample.volume });

    expect(result.rulesVersion).toBe("mvp-1");
    expect(result.recommendation).toBe(sample.recommendation);
    expect(result.currentMonthlyLabor).toBeCloseTo(sample.labor, 8);
    expect(findVariant(result, "automation").base.netYear).toBeCloseTo(sample.automation, 8);
    expect(findVariant(result, "ai").base.netYear).toBeCloseTo(sample.ai, 8);
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it.each([
    [0, "baseline"],
    [325, "baseline"],
    [326, "automation"],
    [1_499, "automation"],
    [1_500, "automation"],
    [1_501, "ai"],
  ])("при %i заявках на границе рекомендует %s", (monthlyVolume, recommendation) => {
    const result = analyze({ ...DEMO_INPUT, monthlyVolume });
    expect(result.recommendation).toBe(recommendation);
  });

  it("показывает разницу эффектов и срок окупаемости выбранного варианта", () => {
    const reasons = analyze(DEMO_INPUT).reasons.join(" ").replace(/\s/g, " ");
    expect(reasons).toContain("на 48 000 ₽ больше");
    expect(reasons).toContain("окупаемости в месяцах составляет 1,88");
  });

  it("считает эффект, ROI и окупаемость для 1 000 заявок", () => {
    const result = analyze(DEMO_INPUT);
    const automation = findVariant(result, "automation").base;
    const ai = findVariant(result, "ai").base;

    expect(automation.grossMonthly).toBe(40_000);
    expect(automation.netMonthly).toBe(32_000);
    expect(automation.roi).toBeCloseTo(207.6923, 4);
    expect(automation.paybackMonths).toBe(1.875);
    expect(ai.grossMonthly).toBe(48_000);
    expect(ai.netMonthly).toBe(33_000);
    expect(ai.roi).toBe(92);
    expect(ai.paybackMonths).toBeCloseTo(3.63636, 5);
    expect(result.readinessScore).toBe(100);
    expect(result.readinessKnownWeight).toBe(100);
    expect(result.readinessMissing).toEqual([]);
    expect(result.blockers).toEqual([]);
  });
});

describe("Готовность", () => {
  it.each([
    { criterion: "baselineMeasured", weight: 25 },
    { criterion: "dataAvailable", weight: 25 },
    { criterion: "integrationPossible", weight: 20 },
    { criterion: "processOwner", weight: 15 },
    { criterion: "dataAccessAllowed", weight: 15 },
  ] as const)("отличает неизвестный критерий $criterion от отрицательного", ({ criterion, weight }) => {
    const unknown = analyze({ ...DEMO_INPUT, readiness: { ...DEMO_INPUT.readiness, [criterion]: null } });
    const rejected = analyze({ ...DEMO_INPUT, readiness: { ...DEMO_INPUT.readiness, [criterion]: false } });

    expect(unknown.readinessScore).toBe(100 - weight);
    expect(unknown.readinessKnownWeight).toBe(100 - weight);
    expect(unknown.readinessMissing).toEqual([criterion]);
    expect(rejected.readinessScore).toBe(100 - weight);
    expect(rejected.readinessKnownWeight).toBe(100);
    expect(rejected.readinessMissing).toEqual([]);
    expect(unknown.recommendation).toBe(criterion === "dataAvailable" ? "automation" : "prepare");
    expect(rejected.recommendation).toBe(criterion === "dataAvailable" ? "automation" : "prepare");
    expect(findVariant(unknown, "ai").eligible).toBe(false);
    expect(findVariant(rejected, "ai").eligible).toBe(false);
  });

  it.each([
    { value: null, reason: "Нет ответа" },
    { value: false, reason: "Не выполнен критерий" },
  ])("блокирует внедрение при доступе к данным $value", ({ value, reason }) => {
    const result = analyze({ ...DEMO_INPUT, readiness: { ...DEMO_INPUT.readiness, dataAccessAllowed: value } });

    expect(result.recommendation).toBe("prepare");
    expect(findVariant(result, "baseline").eligible).toBe(true);
    expect(findVariant(result, "automation").eligible).toBe(false);
    expect(findVariant(result, "ai").eligible).toBe(false);
    expect(result.blockers).toHaveLength(1);
    expect(result.blockers[0]).toContain(reason);
    expect(result.blockers[0]).toContain("разрешение на использование данных");
    expect(result.reasons.join(" ")).toContain(result.blockers[0]);
  });

  it("применяет порог 70 баллов для ИИ", () => {
    const result = analyze({
      ...DEMO_INPUT,
      readiness: { ...DEMO_INPUT.readiness, baselineMeasured: false, processOwner: false },
    });
    expect(result.readinessScore).toBe(60);
    expect(findVariant(result, "ai").reasons.join(" ")).toContain("70 баллов");
  });
});

describe("Экономика и выбор стратегии", () => {
  it("считает три сценария и ограничивает сокращение времени диапазоном от 0 до 1", () => {
    const result = analyze({
      ...DEMO_INPUT,
      automation: { ...DEMO_INPUT.automation, timeReduction: 0.1 },
      ai: { ...DEMO_INPUT.ai, timeReduction: 0.9 },
    });
    const automation = findVariant(result, "automation");
    const ai = findVariant(result, "ai");

    expect(automation.conservative.reduction).toBe(0);
    expect(automation.conservative.netYear).toBe(-156_000);
    expect(automation.optimistic.reduction).toBe(0.25);
    expect(automation.optimistic.netYear).toBe(84_000);
    expect(ai.conservative.reduction).toBeCloseTo(0.75, 10);
    expect(ai.optimistic.reduction).toBe(1);
    expect(ai.optimistic.grossMonthly).toBe(80_000);
  });

  it("возвращает нулевое изменение для текущего процесса во всех сценариях", () => {
    const result = analyze(DEMO_INPUT);
    const baseline = findVariant(result, "baseline");
    const unchanged = {
      reduction: 0, grossMonthly: 0, netMonthly: 0, netYear: 0, roi: null, paybackMonths: null,
    };

    expect(result.currentMonthlyLabor).toBe(100_000);
    expect(baseline.conservative).toEqual(unchanged);
    expect(baseline.base).toEqual(unchanged);
    expect(baseline.optimistic).toEqual(unchanged);
  });

  it("учитывает нулевой эффект и отрицательную экономику", () => {
    const result = analyze({ ...DEMO_INPUT, realizationFactor: 0 });
    const automation = findVariant(result, "automation");

    expect(result.recommendation).toBe("baseline");
    expect(automation.base).toMatchObject({
      grossMonthly: 0, netMonthly: -8_000, netYear: -156_000, roi: -100, paybackMonths: null,
    });
  });

  it("при нулевых затратах возвращает null для ROI и ноль для окупаемости при положительном эффекте", () => {
    const automation = { ...DEMO_INPUT.automation, setupCost: 0, monthlyCost: 0 };
    const result = analyze({ ...DEMO_INPUT, budget: 0, automation });
    const noVolume = analyze({ ...DEMO_INPUT, monthlyVolume: 0, budget: 0, automation });

    expect(result.recommendation).toBe("automation");
    expect(findVariant(result, "automation").base).toMatchObject({ roi: null, paybackMonths: 0 });
    expect(noVolume.recommendation).toBe("baseline");
    expect(findVariant(noVolume, "automation").base).toMatchObject({ netYear: 0, roi: null, paybackMonths: null });
  });

  it("требует положительный результат за первый год", () => {
    const result = analyze({
      ...DEMO_INPUT,
      budget: 48_000,
      automation: { ...DEMO_INPUT.automation, setupCost: 48_000, monthlyCost: 36_000 },
    });
    const automation = findVariant(result, "automation");

    expect(automation.base.netMonthly).toBe(4_000);
    expect(automation.base.netYear).toBe(0);
    expect(automation.base.paybackMonths).toBe(12);
    expect(automation.eligible).toBe(false);
    expect(result.recommendation).toBe("baseline");
  });

  it("объясняет ограничения бюджета и допускает затраты ровно на сумму бюджета", () => {
    const tooLow = analyze({ ...DEMO_INPUT, budget: 50_000 });
    const enoughForAutomation = analyze({ ...DEMO_INPUT, monthlyVolume: 2_000, budget: 60_000 });

    expect(tooLow.recommendation).toBe("baseline");
    expect(tooLow.reasons.join(" ")).toContain("затраты превышают бюджет");
    expect(enoughForAutomation.recommendation).toBe("automation");
    expect(enoughForAutomation.reasons.join(" ").replace(/\s/g, " ")).toContain("на 60 000 ₽");
  });

  it("исключает вариант с недостаточным качеством", () => {
    const result = analyze({ ...DEMO_INPUT, automation: { ...DEMO_INPUT.automation, qualityMeetsTarget: false } });

    expect(result.recommendation).toBe("ai");
    expect(findVariant(result, "automation").reasons).toContain("Прогнозное качество ниже целевого.");
  });

  it("при равном эффекте предпочитает автоматизацию", () => {
    const result = analyze({ ...DEMO_INPUT, ai: { ...DEMO_INPUT.automation } });

    expect(result.recommendation).toBe("automation");
    expect(result.reasons.join(" ")).toContain("эффект первого года одинаковый");
  });

  it("предупреждает о риске отрицательного консервативного сценария", () => {
    const result = analyze({ ...DEMO_INPUT, monthlyVolume: 400 });

    expect(result.recommendation).toBe("automation");
    expect(findVariant(result, "automation").base.netYear).toBeGreaterThan(0);
    expect(findVariant(result, "automation").conservative.netYear).toBeLessThan(0);
    expect(result.reasons.join(" ")).toContain("рискует не окупиться за первый год");
  });

  it("оставляет текущий процесс, если одной подготовки недостаточно", () => {
    const readiness = { ...DEMO_INPUT.readiness, dataAccessAllowed: null };

    expect(analyze({ ...DEMO_INPUT, readiness, budget: 50_000 }).recommendation).toBe("baseline");
    expect(analyze({ ...DEMO_INPUT, readiness, monthlyVolume: 100 }).recommendation).toBe("baseline");
    expect(analyze({
      ...DEMO_INPUT,
      readiness,
      automation: { ...DEMO_INPUT.automation, qualityMeetsTarget: false },
      ai: { ...DEMO_INPUT.ai, qualityMeetsTarget: false },
    }).recommendation).toBe("baseline");
  });
});

describe("Валидация и воспроизводимость", () => {
  const invalidInputs: [string, Partial<AnalysisInput>][] = [
    ["process", { process: " " }],
    ["process", { process: "а".repeat(301) }],
    ["monthlyVolume", { monthlyVolume: NaN }],
    ["monthlyVolume", { monthlyVolume: 1.5 }],
    ["monthlyVolume", { monthlyVolume: 10_000_001 }],
    ["minutesPerItem", { minutesPerItem: Infinity }],
    ["minutesPerItem", { minutesPerItem: 1441 }],
    ["budget", { budget: 1_000_000_001 }],
    ["ai.setupCost", { ai: { ...DEMO_INPUT.ai, setupCost: 1_000_000_001 } }],
    ["hourlyCost", { hourlyCost: -1 }],
    ["budget", { budget: -1 }],
    ["realizationFactor", { realizationFactor: 1.01 }],
    ["automation.setupCost", { automation: { ...DEMO_INPUT.automation, setupCost: -1 } }],
    ["ai.monthlyCost", { ai: { ...DEMO_INPUT.ai, monthlyCost: -1 } }],
    ["ai.timeReduction", { ai: { ...DEMO_INPUT.ai, timeReduction: -0.01 } }],
    ["ai.timeReduction", { ai: { ...DEMO_INPUT.ai, timeReduction: 1.01 } }],
  ];

  it.each(invalidInputs)("отклоняет неверное поле %s", (field, values) => {
    expect(() => analyze({ ...DEMO_INPUT, ...values })).toThrow(field);
  });

  it("отклоняет незаполненные числовые поля вместо подстановки нуля", () => {
    const incompleteInput = { ...DEMO_INPUT, hourlyCost: null } as unknown as AnalysisInput;
    expect(() => analyze(incompleteInput)).toThrow("hourlyCost");
  });

  it("требует передать отсутствующий ответ о готовности явно как null", () => {
    const { dataAccessAllowed, ...partialReadiness } = DEMO_INPUT.readiness;
    expect(dataAccessAllowed).toBe(true);
    const readiness = partialReadiness as AnalysisInput["readiness"];
    expect(() => analyze({ ...DEMO_INPUT, readiness })).toThrow("readiness.dataAccessAllowed");
  });

  it("возвращает ошибку при числовом переполнении расчёта", () => {
    expect(() => analyze({
      ...DEMO_INPUT,
      ai: { ...DEMO_INPUT.ai, setupCost: Number.MIN_VALUE, monthlyCost: 0 },
    })).toThrow("числовой диапазон");
  });

  it("не меняет вход и возвращает тот же результат при повторном вызове", () => {
    const input = structuredClone(DEMO_INPUT);
    Object.freeze(input.readiness);
    Object.freeze(input.automation);
    Object.freeze(input.ai);
    Object.freeze(input);

    const result = analyze(input);
    expect(analyze(input)).toEqual(result);
    expect(input).toEqual(DEMO_INPUT);
  });
});
