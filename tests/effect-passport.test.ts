import { expect, it } from "vitest";
import { createPassport } from "@/server/passport";
import { DEMO_INPUT } from "@/shared/contracts";

it("показывает прогноз выбранной стратегии без повторного добавления экономии", () => {
  const { passport } = createPassport({ ...DEMO_INPUT, effects: [
    { kind: "defects", baseline: 0.1, automation: 0.1, ai: 0.05, unitValue: 100 },
  ] });
  expect(passport?.kpis).toContainEqual({
    name: "Доля брака", baseline: "10%", target: "5% (прогноз)",
    verification: expect.stringContaining("100 ₽ за единицу брака"),
  });
  const monthly = passport?.kpis.find(item => item.name === "Чистый месячный эффект");
  expect(monthly?.target.replace(/\s/g, "")).toMatch(/^38000₽/);
});

it("показывает часы и километры без перевода в проценты", () => {
  const { passport } = createPassport({ ...DEMO_INPUT, effects: [
    { kind: "distance", baseline: 20, automation: 15, ai: 19, unitValue: 5 },
    { kind: "downtime", baseline: 0.5, automation: 0, ai: 0.25, unitValue: 10 },
  ] });
  expect(passport?.kpis).toContainEqual(expect.objectContaining({
    baseline: "20 км на операцию", target: "15 км на операцию (прогноз)",
    verification: expect.stringContaining("5 ₽/км"),
  }));
  expect(passport?.kpis).toContainEqual(expect.objectContaining({
    baseline: "0,5 ч на операцию", target: "0 ч на операцию (прогноз)",
    verification: expect.stringContaining("10 ₽/ч"),
  }));
});
