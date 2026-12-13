import { randomInt, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEMO_INPUT } from "@/shared/contracts";
import type { ChatMarketplaceResponse, CaseRecord, DeveloperCase, DeveloperProfile, MarketplaceMatchesResponse, MarketplacePassportResponse, ProfileRecord } from "@/shared/marketplace";
import type { ProjectProfile } from "@/shared/matching";
import { POST as signup } from "@/app/api/account/route";
import { POST as chatMatches } from "@/app/api/marketplace/chat-matches/route";
import { POST as chatPassport } from "@/app/api/marketplace/chat-passport/route";
import { GET as begin } from "@/app/api/auth/github/route";
import { GET as callback } from "@/app/api/auth/github/callback/route";
import { DELETE as logout, GET as session } from "@/app/api/auth/session/route";
import { GET as getProfile, PUT as saveProfile, POST as submitProfile } from "@/app/api/marketplace/profile/route";
import { GET as listCases, POST as addCase, PATCH as submitCase, PUT as editCase } from "@/app/api/marketplace/cases/route";
import { POST as inspectEvidence } from "@/app/api/marketplace/moderation/github/route";
import { GET as getReviews, POST as startReview, PATCH as pay } from "@/app/api/marketplace/reviews/route";
import { POST as review } from "@/app/api/marketplace/moderation/route";
import { POST as createPassport } from "@/app/api/marketplace/passports/route";
import { GET as findMatches } from "@/app/api/marketplace/passports/[id]/matches/route";
import { database } from "@/server/marketplace/db";
import { githubEvidencePath } from "@/server/marketplace/github-evidence";

const base = "http://127.0.0.1:3130";
const testDb = process.env.MARKETPLACE_TEST_DATABASE_URL;
const engineer = randomInt(100_000, 1_000_000);
const other = engineer + 1;
const moderator = engineer + 2;
const ineligible = engineer + 3;
let activeIdentity: number;
const actors: string[] = [];

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
function request(path: string, method: Method = "GET", cookie = "", body?: unknown, origin = base) {
  return new NextRequest(base + path, {
    method,
    headers: { Cookie: cookie, Origin: origin, Host: new URL(base).host, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function login(account: number, destination = "/api/auth/session") {
  activeIdentity = account;
  const redirect = begin(request("/api/auth/github?returnTo=" + encodeURIComponent(destination)));
  expect(redirect.status).toBe(302);
  const target = new URL(redirect.headers.get("location")!);
  expect(target.hostname).toBe("github.com");
  expect(target.searchParams.get("code_challenge_method")).toBe("S256");
  expect(target.searchParams.get("scope")).toBeNull();
  const flow = redirect.cookies.get("rosa_github_flow")?.value;
  expect(flow).toBeTruthy();
  const browserCookie = "rosa_github_flow=" + encodeURIComponent(flow!);
  const bad = await callback(request("/api/auth/github/callback?code=abc&state=wrong", "GET", browserCookie));
  expect(bad.status).toBe(400);
  const response = await callback(request(
    "/api/auth/github/callback?code=abc&state=" + target.searchParams.get("state"), "GET", browserCookie,
  ));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(base + destination);
  const authCookie = response.cookies.get("rosa_marketplace_session")!;
  expect(authCookie.httpOnly).toBe(true);
  const cookie = "rosa_marketplace_session=" + authCookie.value;
  const info = await session(request("/api/auth/session", "GET", cookie));
  const { user } = await info.json();
  expect(user.githubLogin).toBe(`dev-${account}`);
  actors.push(user.id);
  return { cookie, id: user.id };
}

const profile: DeveloperProfile = {
  name: "Rosa developer", summary: "Обработка заявок и интеграция с CRM", format: "team", tasks: ["requests"],
  strategies: ["automation", "ai"], skills: ["api"], integrations: ["crm"], availablePeople: 2,
  deliveryDays: 23, setupPrice: 55_000, support: true,
};

const example: DeveloperCase = {
  title: "Заявки", contribution: "Я написал интеграцию и обработчик заявок.",
  industry: "retail", task: "requests", evidenceUrls: ["https://github.com/rosa-test/requests/pull/42"], result: null,
};

const project: ProjectProfile = {
  industry: "retail", task: "requests", target: { metric: "timeReduction", percent: 45 },
  requiredSkills: ["api"], requiredIntegrations: ["crm"], requireIndustryExperience: false, requireSupport: true,
  allowedFormats: [], minTeamSize: 1, deadlineDays: 60, dataComplexity: "low", critical: false, sites: 1,
};

it("accepts only canonical GitHub repository and PR links for API lookup", () => {
  expect(githubEvidencePath("https://github.com/owner/project/pull/1")).toEqual({ kind: "pull", path: "/repos/owner/project/pulls/1" });
  expect(githubEvidencePath("https://github.com.evil.example/owner/project")).toBeNull();
  expect(githubEvidencePath("https://github.com/owner/project/issues/1")).toBeNull();
});

describe.skipIf(!testDb)("Marketplace against PostgreSQL", () => {
  beforeAll(() => {
    vi.stubEnv("DATABASE_URL", testDb);
    vi.stubEnv("ROSA_TEST_PAYMENTS", "true");
    vi.stubEnv("ROSA_TEST_AMOUNT_MINOR", "12345");
    vi.stubEnv("ROSA_APP_ORIGIN", base);
    vi.stubEnv("GITHUB_CLIENT_ID", "marketplace-test");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "fake-test-secret");
    vi.stubEnv("MARKETPLACE_MODERATOR_IDS", String(moderator));
    vi.stubGlobal("fetch", vi.fn(async (value: string | URL, init?: RequestInit) => {
      const url = String(value);
      if (url === "https://github.com/login/oauth/access_token") {
        expect((init?.body as URLSearchParams).get("code_verifier")).toMatch(/^[\w-]{43}$/);
        return Response.json({ access_token: "mocked-token" });
      }
      if (url === "https://api.github.com/user") {
        return Response.json({ id: activeIdentity, login: `dev-${activeIdentity}`, type: "User" });
      }
      if (url === "https://api.github.com/repos/rosa-test/requests/pulls/42") {
        return Response.json({ user: { id: engineer, login: `dev-${engineer}` }, merged: true });
      }
      throw new Error("Unexpected upstream URL");
    }));
  });

  afterAll(async () => {
    const db = database();
    try {
      await db.query("DELETE FROM marketplace_passports WHERE user_id = ANY($1::uuid[])", [actors]);
      await db.query("DELETE FROM marketplace_cases WHERE user_id = ANY($1::uuid[])", [actors]);
      await db.query("DELETE FROM marketplace_profiles WHERE user_id = ANY($1::uuid[])", [actors]);
      await db.query("DELETE FROM rosa_users WHERE id = ANY($1::uuid[])", [actors]);
    } finally {
      await db.end();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("returns cancelled developer logins to the form without creating a session", async () => {
    const start = begin(request("/api/auth/github?returnTo=/developer"));
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    const flow = start.cookies.get("rosa_github_flow")!.value;
    const result = await callback(request(
      "/api/auth/github/callback?error=access_denied&state=" + state, "GET", "rosa_github_flow=" + encodeURIComponent(flow),
    ));
    expect(result.status).toBe(303);
    expect(result.headers.get("location")).toBe(base + "/developer?login=cancelled");
    expect(result.cookies.get("rosa_github_flow")?.value).toBe("");
    expect(result.cookies.has("rosa_marketplace_session")).toBe(false);
  });

  it("ranks up to ten chat candidates for a company account and keeps demo offers out of its passport", async () => {
    vi.stubEnv("ROSA_DB", ":memory:");
    const registration = await signup(request("/api/account", "POST", "", {
      action: "register", email: "marketplace-chat@example.org", name: "Entrepreneur", password: "local-test-password",
    }));
    expect(registration.status).toBe(200);
    const cookie = registration.headers.getSetCookie()[0].split(";")[0];
    const matchingPath = "/api/marketplace/chat-matches";
    const passportPath = "/api/marketplace/chat-passport";
    const skill = 'chat-market-' + randomUUID();
    const body = { input: DEMO_INPUT, project: { ...project, requiredSkills: [skill] } };
    expect((await chatMatches(request(matchingPath, "POST", "", body))).status).toBe(401);
    expect((await chatMatches(request(matchingPath, "POST", cookie, body, "https://foreign.test"))).status).toBe(403);
    const db = database();
    const contacts = "https://example.org/market-contact";
    let confirmed = "";
    for (let index = 0; index < 12; index++) {
      const id = randomUUID();
      actors.push(id);
      await db.query("INSERT INTO rosa_users (id, github_id, github_login) VALUES ($1, $2, $3)", [id, id, `market-${index}`]);
      const details: DeveloperProfile = { ...profile, skills: [skill], setupPrice: index === 11 ? 999_999 : 30_000 + index * 3_000 };
      if (index === 10) Object.assign(details, { contactUrl: contacts }); // Старый профиль до удаления поля.
      await db.query("INSERT INTO marketplace_profiles (user_id, details, status) VALUES ($1, $2, 'published')", [id, details]);
      if (index === 10) {
        confirmed = id;
        await db.query("INSERT INTO marketplace_cases (id, user_id, details, status, experience_verified) VALUES ($1, $2, $3, 'approved', true)",
          [randomUUID(), id, example]);
      }
    }
    const output = await chatMatches(request(matchingPath, "POST", cookie, body));
    expect(output.status).toBe(200);
    const data: ChatMarketplaceResponse = await output.json();
    expect(data.matches).toHaveLength(10);
    expect(data.matches[0]).toMatchObject({ id: confirmed, verification: "verified_relevant", verifiedIndustries: ["retail"] });
    expect(data.matches[0].reasons.join(" ")).toContain("Ваша отрасль — Розничная торговля");
    const free = data.matches[1];
    await db.query(
      `INSERT INTO marketplace_cases (id, user_id, details, status) VALUES
        ($1, $2, $3, 'approved'), ($4, $2, $5, 'approved'), ($6, $2, $7, 'draft')`,
      [randomUUID(), free.id, { ...example, industry: "medicine" },
        randomUUID(), { ...example, industry: "education", task: "documents" },
        randomUUID(), { ...example, industry: "logistics" }],
    );
    const updated: ChatMarketplaceResponse = await (await chatMatches(request(matchingPath, "POST", cookie, body))).json();
    expect(updated.matches[1]).toEqual({
      ...free, reasons: [...free.reasons, "Заявлено исполнителем без проверки и приоритета. Та же задача в других отраслях — Медицина."],
    });
    expect(JSON.stringify(updated)).not.toContain(example.evidenceUrls[0]);
    expect(JSON.stringify(updated)).not.toContain(example.contribution);
    expect(JSON.stringify(data)).not.toContain(contacts);
    expect(data.matches.every(item => !("contactUrl" in item))).toBe(true);
    expect(data.matches.slice(1).every(item => item.verification === "self_reported")).toBe(true);
    expect((await chatMatches(request(matchingPath, "POST", cookie, { ...body, input: { ...DEMO_INPUT, monthlyVolume: 100 } }))).status).toBe(422);
    const passport = await chatPassport(request(passportPath, "POST", cookie, body));
    expect(passport.status).toBe(200);
    expect(await passport.json()).toMatchObject({ passport: { title: expect.any(String) }, solutions: [] });
  });

  it("authenticates, moderates real records, ranks eligible verified experience and isolates data", async () => {
    const first = await login(engineer, "/developer");
    const second = await login(other);
    const admin = await login(moderator);
    const incompatible = await login(ineligible);
    expect((await getProfile(request("/api/marketplace/profile"))).status).toBe(401);

    const profiles = [
      { owner: first, details: profile },
      { owner: second, details: { ...profile, name: "Lower price", setupPrice: 50_000 } },
      { owner: incompatible, details: { ...profile, name: "Over budget", setupPrice: 990_000 } },
    ];
    for (const { owner, details } of profiles) {
      const route = "/api/marketplace/profile";
      const withContact = { ...details, contactUrl: "https://example.org/contact" };
      expect((await saveProfile(request(route, "PUT", owner.cookie, { details: withContact, revision: null }))).status).toBe(400);
      const save = await saveProfile(request(route, "PUT", owner.cookie, { details, revision: null }));
      expect(save.status).toBe(200);
      const draft: ProfileRecord = (await save.json()).profile;
      await database().query("UPDATE marketplace_profiles SET details = $2 WHERE user_id = $1", [draft.id, withContact]);
      const loaded = await getProfile(request(route, "GET", owner.cookie));
      expect((await loaded.json()).profile.details).toEqual(details);
      const submit = await submitProfile(request(route, "POST", owner.cookie, { action: "submit", revision: draft.revision }));
      const pending: ProfileRecord = (await submit.json()).profile;
      expect(pending.details).toEqual(details);
      const decision = { kind: "profile", approve: true, id: pending.id, revision: pending.revision };
      expect((await review(request("/api/marketplace/moderation", "POST", owner.cookie, decision))).status).toBe(403);
      expect((await review(request("/api/marketplace/moderation", "POST", admin.cookie, decision))).status).toBe(200);
    }

    async function confirmCase(cookie: string) {
      const add = await addCase(request("/api/marketplace/cases", "POST", cookie, example));
      expect(add.status).toBe(201);
      const opened: CaseRecord = (await add.json()).case;
      const action = { id: opened.id, revision: opened.revision, action: "submit" };
      const path = "/api/marketplace/reviews";
      const payload = { id: opened.id, revision: opened.revision };
      const create = () => startReview(request(path, "POST", cookie, payload)).then(r => r.json()).then(data => data.review);
      expect((await submitCase(request("/api/marketplace/cases", "PATCH", cookie, action))).status).toBe(402);
      expect((await startReview(request(path, "POST", second.cookie, payload))).status).toBe(409);
      const [attempt, duplicate] = await Promise.all([create(), create()]);
      expect(attempt).toMatchObject({ amountMinor: 12345, currency: "RUB", paymentStatus: "pending" });
      expect(duplicate).toEqual(attempt);
      const finish = (paymentId: string, outcome = "paid") => pay(request(path, "PATCH", cookie, { ...payload, paymentId, outcome }));
      expect((await finish(randomUUID())).status).toBe(409);
      expect((await finish(attempt.paymentId, "cancelled")).status).toBe(200);
      const retry = await create();
      expect(retry.id).toBe(attempt.id);
      expect(retry.paymentId).not.toBe(attempt.paymentId);
      expect((await finish(attempt.paymentId)).status).toBe(409);
      expect((await finish(retry.paymentId, "failed")).status).toBe(200);
      const last = await create();
      vi.stubEnv("NODE_ENV", "production");
      expect((await finish(last.paymentId)).status).toBe(503);
      vi.stubEnv("NODE_ENV", "test");
      const db = database();
      const changeAmount = (value: number) => db.query("UPDATE marketplace_review_payments SET amount_minor=$2 WHERE external_id=$1", [last.paymentId, value]);
      await changeAmount(1);
      expect((await finish(last.paymentId)).status).toBe(409);
      await changeAmount(last.amountMinor);
      const paid = await (await finish(last.paymentId)).json();
      expect(paid.review.paymentStatus).toBe("paid");
      expect(await (await finish(last.paymentId)).json()).toEqual(paid);
      expect((await (await getReviews(request(path, "GET", second.cookie))).json()).reviews).toEqual([]);
      let pending: CaseRecord = paid.case;
      expect(pending).toMatchObject({ status: "pending", experienceVerified: false, kpiVerified: false });
      if (cookie === first.cookie) {
        const rejected = await review(request("/api/marketplace/moderation", "POST", admin.cookie, {
          kind: "case", id: opened.id, revision: pending.revision, approve: false, note: "Уточните роль",
          experienceVerified: false, kpiVerified: false,
        }));
        const correction = await editCase(request("/api/marketplace/cases", "PUT", cookie, {
          id: opened.id, revision: (await rejected.json()).case.revision,
          details: { ...example, contribution: "Я проектировал API и настроил интеграцию." },
        }));
        const revision = (await correction.json()).case.revision;
        const resent = await submitCase(request("/api/marketplace/cases", "PATCH", cookie, { ...action, revision }));
        pending = (await resent.json()).case;
        expect((await (await getReviews(request(path, "GET", cookie))).json()).reviews).toMatchObject([
          { paymentId: last.paymentId, paymentStatus: "paid", reviewRevision: pending.revision },
        ]);
      }
      const decision = { kind: "case", approve: true, id: pending.id, revision: pending.revision, experienceVerified: true, kpiVerified: false };
      if (cookie === first.cookie) {
        const check = await inspectEvidence(request("/api/marketplace/moderation/github", "POST", admin.cookie, { caseId: opened.id, linkIndex: 0 }));
        expect(await check.json()).toMatchObject({ kind: "pull", accountMatches: true, merged: true });
        expect((await review(request("/api/marketplace/moderation", "POST", admin.cookie, { ...decision, kpiVerified: true }))).status).toBe(409);
      }
      const accepted = await review(request("/api/marketplace/moderation", "POST", admin.cookie, decision));
      expect(accepted.status).toBe(200);
      expect((await review(request("/api/marketplace/moderation", "POST", admin.cookie, decision))).status).toBe(409);
      return (await accepted.json()).case as CaseRecord;
    }

    const established = await confirmCase(first.cookie);
    await confirmCase(incompatible.cookie);
    expect((await editCase(request("/api/marketplace/cases", "PUT", second.cookie, {
      id: established.id, revision: established.revision, details: example,
    }))).status).toBe(409);
    expect(await (await listCases(request("/api/marketplace/cases", "GET", second.cookie))).json()).toEqual({ cases: [] });

    const creation = request("/api/marketplace/passports", "POST", second.cookie, { input: DEMO_INPUT, project });
    const passportResponse = await createPassport(creation);
    expect(passportResponse.status).toBe(201);
    const { passportId } = await passportResponse.json() as MarketplacePassportResponse;
    const context = { params: Promise.resolve({ id: passportId }) };
    const path = `/api/marketplace/passports/${passportId}/matches`;
    expect((await findMatches(request(path, "GET", first.cookie), context)).status).toBe(404);
    const shortlist = await (await findMatches(request(path, "GET", second.cookie), context)).json() as MarketplaceMatchesResponse;
    expect(shortlist.matches.map(item => [item.id, item.verification])).toEqual([
      [first.id, "verified_relevant"], [second.id, "self_reported"],
    ]);
    expect(JSON.stringify(shortlist)).not.toContain("https://github.com/rosa-test");
    expect(shortlist.matches[0]?.verifiedCases).toBe(0);

    const changed = await editCase(request("/api/marketplace/cases", "PUT", first.cookie, {
      id: established.id, revision: established.revision, details: example,
    }));
    const edited = (await changed.json()).case;
    expect(edited).toMatchObject({ status: "draft", experienceVerified: false, kpiVerified: false });
    expect((await submitCase(request("/api/marketplace/cases", "PATCH", first.cookie,
      { id: edited.id, revision: edited.revision, action: "submit" }))).status).toBe(402);
    expect((await logout(request("/api/auth/session", "DELETE", first.cookie, undefined, "https://elsewhere.test"))).status).toBe(403);
    expect((await logout(request("/api/auth/session", "DELETE", first.cookie))).status).toBe(204);
    expect(await (await session(request("/api/auth/session", "GET", first.cookie))).json()).toEqual({ user: null });
  });
});
