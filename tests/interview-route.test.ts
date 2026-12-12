import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/interview/route";

const origin = "http://127.0.0.1:39179";
const messages = [{ role: "user", content: "В клинике теряются заявки пациентов." }];
const goal = "Уточни желаемый результат для этого процесса. Спроси, что должно измениться для клиента, без запроса цифр.";
const clinic = { process: "Обработка заявок", messages, goal };
const volume = "Уточни общее количество всех входящих заявок за обычный месяц.";
const generate = vi.fn();

beforeEach(() => {
  vi.stubEnv("LLM_PROVIDER", "ollama");
  vi.stubEnv("LLM_MODE", "auto");
  vi.stubGlobal("fetch", generate);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function ask(input: object, content = "") {
  generate.mockResolvedValue(Response.json({ message: { content } }));
  const result = await POST(new Request(origin + "/api/interview", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(input),
  }));
  return (await result.json()).reply;
}

it("сохраняет хороший вопрос о результате", async () => {
  const q = "Что вы хотите изменить в обработке заявок пациентов?";
  expect(await ask(clinic, q)).toBe(q);
});

it.each([
  "Какие из следующих действия или предметов из вашего рассказа клиента наиболее важны для вас в процессе обработки заявок?",
  "Сколько заявок в месяц вы хотите получать?",
  "Кто принимает заявки? Когда?",
])("не подменяет цель и не пересказывает задание — %s", async bad => {
  expect(await ask(clinic, bad)).toMatch(/изменили .*заявок\?$/);
});

it("спрашивает про полный поток вместо брака", async () => {
  const data = { process: "Сортировка яблок", messages: [{ role: "user", content: "На ферме сортируем яблоки" }], goal: "Уточни количество таких случаев за месяц." };
  expect(await ask(data, "Сколько бракованных яблок за месяц?")).toMatch(/Сколько всего яблок.*месяц/);
});

it("не повторяет предыдущий вопрос после изменения пунктуации", async () => {
  const prev = { role: "assistant", content: "Сколько заявок за месяц?" };
  const q = await ask({ ...clinic, goal: volume, messages: [prev, ...messages] }, "Сколько, примерно, заявок за месяц?");
  expect(q).not.toContain("примерно");
  expect(q).toMatch(/заявок.*месяц/);
});

it("сохраняет единицу работы для документов", async () => {
  const q = await ask({ ...clinic, process: "Проверка документов", goal: "Уточни время в минутах на один документ." }, "Сколько минут занимает проверка одной заявки?");
  expect(q).toContain("одного документа");
});

it("отличает знакомство от перехода к вопросам и помнит компанию", async () => {
  const input = { context: "", messages };
  expect(await ask({ ...input, intent: "meet" })).toContain("компания");
  expect(await ask({ ...input, intent: "skip" })).not.toContain("компания");
  expect(await ask({ ...input, intent: "answer", companyName: "Лилия",
    messages: [{ role: "user", content: "Как называется наша компания?" }] })).toContain("Лилия");
});
