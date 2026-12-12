import { randomInt, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/auth/developer/route";
import { GET as begin } from "@/app/api/auth/github/route";
import { GET as finish } from "@/app/api/auth/github/callback/route";
import { GET as session, DELETE as logout } from "@/app/api/auth/session/route";
import { database } from "@/server/marketplace/db";

const base = "http://127.0.0.1:3130";
const testDb = process.env.MARKETPLACE_TEST_DATABASE_URL;
const password: string = randomUUID();
const email = randomUUID() + "@example.org";
const ids: string[] = [];
const identity = randomInt(10000000, 99999999);
const cookie = (response: Response) => response.headers.get("set-cookie")!.split(";")[0];
function request(path: string, value = "", method = "GET", data?: object) {
  return new NextRequest(base + path, { method, headers: { Cookie: value, Origin: base, "Content-Type": "application/json" },
    body: data && JSON.stringify(data) });
}
function login(action: string, address = email, value = "", secret = password) {
  return POST(request("/api/auth/developer", value, "POST", { action, email: address, password: secret }));
}
function oauth(value: string, link: boolean) {
  const response = begin(request("/api/auth/github?returnTo=/developer" + (link ? "&link=1" : ""), value));
  const state = new URL(response.headers.get("location")!).searchParams.get("state");
  const challenge = cookie(response);
  return (sessionCookie = value, cancel = false) => finish(request(
    "/api/auth/github/callback?state=" + state + (cancel ? "&error=access_denied" : "&code=test"),
    [challenge, sessionCookie].filter(Boolean).join("; ")));
}

describe.skipIf(!testDb)("Отдельная учётная запись исполнителя", () => {
  beforeAll(() => {
    vi.stubEnv("DATABASE_URL", testDb);
    vi.stubEnv("ROSA_APP_ORIGIN", base);
    vi.stubEnv("GITHUB_CLIENT_ID", "");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "");
  });
  afterAll(async () => {
    await database().query("DELETE FROM rosa_users WHERE id = ANY($1::uuid[])", [ids]);
    await database().end();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("регистрирует без GitHub, нормализует почту и отзывает сессию", async () => {
    const response = await login("register", " " + email.toUpperCase() + " ");
    expect(response.status).toBe(200);
    const { user } = await response.json();
    ids.push(user.id);
    expect(user).toEqual({id:user.id, githubLogin:null, hasPassword:true, moderator:false});
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    expect((await login("register")).status).toBe(409);
    expect((await login("login", email, "", "wrong-password")).status).toBe(401);
    expect((await login("attach")).status).toBe(401);
    expect((await logout(request("/api/auth/session", cookie(response), "DELETE"))).status).toBe(204);
    expect(await (await session(request("/api/auth/session", cookie(response)))).json()).toEqual({user:null});
    expect((await (await login("login")).json()).user.id).toBe(user.id);
  });
  it("привязка требует ту же сессию, отменяется и запрещает конфликт идентичностей", async () => {
    vi.stubEnv("GITHUB_CLIENT_ID", "test");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "test");
    let githubId = identity;
    vi.stubGlobal("fetch", async (url:string) => Response.json(url.endsWith("/user")
      ? {id:githubId,login:"tester",type:"User"} : {access_token:"test"}));
    const a = await login("register", "a" + email);
    const b = await login("register", "b" + email);
    const first = (await a.json()).user.id;
    ids.push(first, (await b.json()).user.id);
    expect((await oauth(cookie(a),true)(cookie(b))).status).toBe(403);
    expect((await oauth(cookie(a),true)(cookie(a),true)).headers.get("location")).toContain("cancelled");
    expect((await oauth(cookie(a),true)()).headers.get("location")).toBe(base+"/developer");
    const linked = await session(request("/api/auth/session",cookie(a)));
    expect((await linked.json()).user).toMatchObject({id:first,githubLogin:"tester"});
    expect((await oauth(cookie(b),true)()).headers.get("location")).toContain("conflict");
    githubId++;
    const old = await oauth("",false)();
    const oldSession = await session(request("/api/auth/session",cookie(old)));
    const legacy = (await oldSession.json()).user;
    ids.push(legacy.id);
    expect(legacy.hasPassword).toBe(false);
    const attached = await login("attach","legacy"+email,cookie(old));
    expect((await attached.json()).user).toMatchObject({id:legacy.id,hasPassword:true});
    expect((await (await login("login","legacy"+email)).json()).user.id).toBe(legacy.id);
  });
});
