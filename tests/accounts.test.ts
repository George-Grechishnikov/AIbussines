import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEMO_INPUT } from "@/shared/contracts";
import { analyze } from "@/core";
import type { Company } from "@/shared/workspace";

// Подменяем путь до загрузки маршрутов, чтобы тесты не касались локальных аккаунтов.
const dir = mkdtempSync(join(tmpdir(), "rosa-accounts-"));
vi.stubEnv("ROSA_DB", join(dir, "test.sqlite"));
const account = await import("@/app/api/account/route");
const workspace = await import("@/app/api/workspace/route");
const { db } = await import("@/server/account");

afterAll(() => {
  db().close();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const base = "http://localhost:3000";
const password = "Rosa!Pass123";
function request(path: string, cookie = "", payload?: unknown, origin = base) {
  return new Request(base + "/api/" + path, {
    method: payload ? "POST" : "GET",
    headers: { origin, host: "localhost:3000", cookie, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function register(email: string) {
  const response = await account.POST(request("account", "", { action: "register", email, password, name: "Иван" }));
  expect(response.status).toBe(200);
  const header = response.headers.get("set-cookie")!;
  expect(header).toMatch(/HttpOnly/i);
  const { user } = await response.json();
  expect(user).toEqual({ id: expect.any(String), email: email.toLowerCase(), name: "Иван" });
  return { cookie: header.split(";")[0], email: user.email as string, id: user.id as string };
}

type Session = Awaited<ReturnType<typeof register>>;
let owner: Session;
let viewer: Session;
let editor: Session;
beforeAll(async () => {
  owner = await register("owner@example.org");
  viewer = await register("viewer@example.org");
  editor = await register("editor@example.org");
});

function post(session: Session, payload: object) {
  return workspace.POST(request("workspace", session.cookie, payload));
}

async function companies(session: Session): Promise<Company[]> {
  const response = await workspace.GET(request("workspace", session.cookie));
  expect(response.status).toBe(200);
  return (await response.json()).companies;
}

async function create(session: Session): Promise<string> {
  const response = await post(session, { action: "create", name: "Ромашка", industry: "Медицина" });
  expect(response.status).toBe(200);
  const { companyId } = await response.json();
  expect(companyId).toBeTruthy();
  return companyId;
}

const save = (companyId: string) => ({ action: "save", companyId, requestId: randomUUID(), input: DEMO_INPUT });

describe("Личный кабинет", () => {
  it("регистрирует один аккаунт на адрес, проверяет пароль и отзывает сеанс при выходе", async () => {
    const member = await register("Ivan@example.org");
    const credentials = { email: member.email, password, name: "Иван" };
    const auth = (action: string, changes = {}) =>
      account.POST(request("account", "", { action, ...credentials, ...changes }));
    expect((await auth("register")).status).toBe(409);
    expect((await auth("login", { password: "wrongpassword" })).status).toBe(401);
    const login = await account.POST(request("account", "", { action: "login", email: member.email, password }));
    expect(login.status).toBe(200);
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const current = async () => (await (await account.GET(request("account", cookie))).json()).user;
    expect((await current()).id).toBe(member.id);
    expect((await account.POST(request("account", cookie, { action: "logout" }))).status).toBe(200);
    expect(await current()).toBeNull();
    expect((await workspace.GET(request("workspace", cookie))).status).toBe(401);
  });

  it("отклоняет запросы изменения данных с другого сайта", async () => {
    const foreign = "https://other.example";
    const logout = request("account", owner.cookie, { action: "logout" }, foreign);
    expect((await account.POST(logout)).status).toBe(403);
    const create = request("workspace", owner.cookie, { action: "create", name: "Чужая", industry: "" }, foreign);
    expect((await workspace.POST(create)).status).toBe(403);
  });

  it("не даёт гостям доступ к компаниям", async () => {
    expect((await workspace.GET(request("workspace"))).status).toBe(401);
    expect((await workspace.POST(request("workspace", "", { action: "create", name: "Клиника", industry: "" }))).status).toBe(401);
  });
});

describe("Диагностики компаний", () => {
  it("не дублирует повторный запрос, пересчитывает версии в ядре и сохраняет исходную", async () => {
    const companyId = await create(owner);
    const first = save(companyId);
    const saved = await post(owner, first);
    expect(saved.status).toBe(200);
    const { reportId } = await saved.json();
    const replay = await post(owner, first);
    expect(replay.status).toBe(200);
    expect((await replay.json()).reportId).toBe(reportId);
    const reports = async () => (await companies(owner)).find(c => c.id === companyId)!.reports;
    const initial = await reports();
    expect(initial).toHaveLength(1);
    expect(initial[0]).toMatchObject({ version: 1, id: reportId, input: DEMO_INPUT, result: analyze(DEMO_INPUT) });
    const input = { ...DEMO_INPUT, monthlyVolume: 2000 };
    expect((await post(owner, { ...first, input })).status).toBe(409);
    const next = { ...save(companyId), input, processId: initial[0].processId };
    expect((await post(owner, next)).status).toBe(200);
    const versions = (await reports()).sort((a, b) => a.version - b.version);
    expect(versions).toHaveLength(2);
    expect(versions[0]).toEqual(initial[0]);
    expect(versions[1]).toMatchObject({ version: 2, processId: next.processId, input, result: analyze(input) });
  });

  it("разделяет одноимённые компании и не позволяет переносить версии по чужому идентификатору", async () => {
    const a = await create(owner);
    const b = await create(editor);
    expect((await post(owner, save(a))).status).toBe(200);
    const { processId } = (await companies(owner)).find(c => c.id === a)!.reports[0];
    expect((await companies(editor)).some(c => c.id === a)).toBe(false);
    expect((await post(editor, save(a))).status).toBe(403);
    expect((await post(editor, { ...save(b), processId })).ok).toBe(false);
    expect((await companies(editor)).find(c => c.id === b)!.reports).toEqual([]);
  });

  it("не записывает некорректные данные", async () => {
    const companyId = await create(owner);
    const payload = { ...save(companyId), input: { ...DEMO_INPUT, monthlyVolume: -5 } };
    expect((await post(owner, payload)).status).toBe(400);
    expect((await companies(owner)).find(c => c.id === companyId)!.reports).toEqual([]);
  });

  it("заменяет старое приглашение и оставляет управление компанией владельцу", async () => {
    const companyId = await create(owner);
    const invite = { action: "invite", companyId, email: editor.email };
    const old = await (await post(owner, { ...invite, role: "viewer" })).json();
    const latest = await (await post(owner, { ...invite, role: "editor" })).json();
    expect((await post(editor, { action: "accept", token: old.token })).status).toBe(403);
    expect((await post(editor, { action: "accept", token: latest.token })).status).toBe(200);
    const update = { action: "update", companyId, name: "Новая клиника", industry: "Стоматология" };
    expect((await post(editor, update)).status).toBe(403);
    expect((await post(owner, update)).status).toBe(200);
    expect((await companies(editor)).find(c => c.id === companyId)).toMatchObject({
      name: update.name, industry: update.industry, role: "editor",
    });
    expect((await post(owner, { action: "remove", companyId, userId: owner.id })).status).toBe(403);
  });

  it("проверяет получателя приглашения, однократность, роли и отзыв доступа", async () => {
    const companyId = await create(owner);
    for (const [member, role] of [[viewer, "viewer"], [editor, "editor"]] as const) {
      const invitation = await post(owner, { action: "invite", companyId, role, email: member.email });
      expect(invitation.status).toBe(200);
      const { token } = await invitation.json();
      expect(token).toBeTruthy();
      const accept = { action: "accept", token };
      expect((await post(owner, accept)).ok).toBe(false);
      expect((await post(member, accept)).status).toBe(200);
      expect((await post(member, accept)).ok).toBe(false);
      expect((await companies(member)).find(c => c.id === companyId)?.role).toBe(role);
    }
    expect((await post(viewer, save(companyId))).status).toBe(403);
    expect((await post(editor, save(companyId))).status).toBe(200);
    expect((await companies(viewer)).find(c => c.id === companyId)!.reports).toHaveLength(1);
    const remove = { action: "remove", companyId, userId: editor.id };
    expect((await post(viewer, remove)).status).toBe(403);
    expect((await post(owner, remove)).status).toBe(200);
    expect((await companies(editor)).some(c => c.id === companyId)).toBe(false);
    expect((await post(editor, save(companyId))).status).toBe(403);
  });
});
