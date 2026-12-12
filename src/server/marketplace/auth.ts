import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ApiFailure, readJsonBody } from "@/server/http";
import { database } from "./db";

const oauthCookie = "rosa_github_flow";
const sessionCookie = "rosa_marketplace_session";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const sessionSeconds = 7 * 86400;
const randomToken = () => randomBytes(32).toString("base64url");
const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");
const noStore = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

const allowedReturnPaths = ["/api/auth/session", "/developer", "/entrepreneur"] as const;
const returnPath = z.enum(allowedReturnPaths);
const flowSchema = z.object({
  ownerSession: z.string().length(64).nullable(),
  state: z.string().regex(tokenPattern),
  verifier: z.string().regex(tokenPattern),
  path: returnPath,
  expiresAt: z.number(),
});
const githubUser = z.object({
  id: z.int().positive(),
  login: z.string().min(1).max(100),
  type: z.literal("User"),
});
const githubToken = z.object({ access_token: z.string().min(1).max(4096) });

export function appOrigin() {
  const raw = process.env.ROSA_APP_ORIGIN;
  try {
    if (!raw) throw new Error();
    const url = new URL(raw);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((!localHttp && url.protocol !== "https:") || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash) throw new Error();
    return url.origin;
  } catch {
    throw new ApiFailure(503, "MARKETPLACE_UNAVAILABLE", "Укажите адрес приложения в ROSA_APP_ORIGIN.");
  }
}

function githubConfig() {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new ApiFailure(503, "GITHUB_OAUTH_UNAVAILABLE", "Вход через GitHub ещё не настроен.");
  }
  const origin = appOrigin();
  return { origin, clientId, clientSecret, callback: origin + "/api/auth/github/callback" };
}

export function developerLoginAvailable() {
  try {
    appOrigin();
    return Boolean(process.env.DATABASE_URL?.trim());
  } catch { return false; }
}

export function githubLoginAvailable() {
  try {
    githubConfig();
    return Boolean(process.env.DATABASE_URL?.trim());
  } catch {
    return false;
  }
}

function cookieOptions(maxAge: number) {
  return { httpOnly: true, secure: appOrigin().startsWith("https:"), sameSite: "lax" as const, path: "/", maxAge };
}

export function assertSameOrigin(request: Request) {
  if (request.headers.get("origin") !== appOrigin()) {
    throw new ApiFailure(403, "ORIGIN_FORBIDDEN", "Изменения доступны с адреса Росы.");
  }
}

export function beginGithubLogin(request: NextRequest) {
  const config = githubConfig();
  const path = returnPath.safeParse(request.nextUrl.searchParams.get("returnTo") ?? "/api/auth/session");
  if (!path.success) throw new ApiFailure(400, "INVALID_RETURN_PATH", "Недопустимый адрес возврата.");
  const linking = request.nextUrl.searchParams.get("link") === "1";
  const ownerSession = linking ? existingToken(request) : null;
  if (linking && !ownerSession) throw new ApiFailure(401, "LOGIN_REQUIRED", "Сначала войдите в кабинет.");
  const state = randomToken();
  const verifier = randomToken();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.callback,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  const response = NextResponse.redirect(authorize, { status: 302, headers: noStore });
  const challengeData = { ownerSession, state, verifier, path: path.data, expiresAt: Date.now() + 600_000 };
  response.cookies.set(oauthCookie, JSON.stringify(challengeData), cookieOptions(600));
  return response;
}

function readFlow(request: NextRequest) {
  let payload: unknown;
  try {
    payload = JSON.parse(request.cookies.get(oauthCookie)?.value ?? "null");
  } catch {
    payload = null;
  }
  const flow = flowSchema.safeParse(payload);
  const state = request.nextUrl.searchParams.get("state");
  if (!flow.success || flow.data.expiresAt < Date.now() || !state || !tokenPattern.test(state) ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(flow.data.state))) {
    throw new ApiFailure(400, "GITHUB_STATE_INVALID", "Начните вход через GitHub заново.");
  }
  if (flow.data.ownerSession && flow.data.ownerSession !== existingToken(request)) {
    throw new ApiFailure(403, "SESSION_CHANGED", "Сеанс изменился. Повторите привязку.");
  }
  return flow.data;
}

async function githubJson(url: string, init: RequestInit) {
  try {
    const response = await fetch(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error();
    }
    return await readJsonBody(response.body);
  } catch {
    throw new ApiFailure(502, "GITHUB_UNAVAILABLE", "GitHub не ответил на запрос входа. Попробуйте ещё раз.");
  }
}

type CookieSource = { cookies: Pick<NextRequest["cookies"], "get"> };
export function existingToken(request: CookieSource) {
  const token = request.cookies.get(sessionCookie)?.value;
  return token && tokenPattern.test(token) ? tokenHash(token) : null;
}

export async function finishGithubLogin(request: NextRequest) {
  const flow = readFlow(request);
  try {
    return await exchangeCode(request, flow);
  } catch (error) {
    if (flow.path !== "/developer") throw error;
    const cancelled = request.nextUrl.searchParams.get("error") === "access_denied";
    const target = new URL("/developer", appOrigin());
    target.searchParams.set("login", cancelled ? "cancelled" : error instanceof ApiFailure && error.status === 409 ? "conflict" : "failed");
    const response = NextResponse.redirect(target, { status: 303, headers: noStore });
    clearGithubFlow(response);
    return response;
  }
}

async function exchangeCode(request: NextRequest, flow: z.infer<typeof flowSchema>) {
  const config = githubConfig();
  const db = database();
  const code = request.nextUrl.searchParams.get("code");
  if (!code || code.length > 512) throw new ApiFailure(400, "GITHUB_CODE_MISSING", "GitHub не предоставил код входа.");
  const token = githubToken.safeParse(await githubJson("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.callback,
      code, code_verifier: flow.verifier,
    }),
  }));
  if (!token.success) throw new ApiFailure(502, "GITHUB_TOKEN_INVALID", "GitHub не подтвердил вход.");
  const identity = githubUser.safeParse(await githubJson("https://api.github.com/user", {
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token.data.access_token}` },
  }));
  if (!identity.success) throw new ApiFailure(502, "GITHUB_USER_INVALID", "GitHub не вернул данные аккаунта.");

  if (flow.ownerSession) {
    // The session identifies the owner. Never replace a different GitHub identity.
    const conflict = new ApiFailure(409, "GITHUB_CONFLICT", "Эта привязка недоступна.");
    try {
      const result = await db.query(
        `UPDATE rosa_users u SET github_id = $1, github_login = $2
         FROM rosa_sessions s WHERE s.user_id = u.id AND s.token_hash = $3
           AND s.expires_at > now() AND (u.github_id IS NULL OR u.github_id = $1)`,
        [String(identity.data.id), identity.data.login, flow.ownerSession],
      );
      if (!result.rowCount) throw conflict;
    } catch (error) {
      if ((error as {code?:string}).code === "23505") throw conflict;
      throw error;
    }
    const response = NextResponse.redirect(new URL(flow.path, config.origin), { status: 303, headers: noStore });
    clearGithubFlow(response);
    return response;
  }

  const session = randomToken();
  // Upsert on the permanent numeric GitHub ID. The login can change.
  await db.query(
    `WITH actor AS (
       INSERT INTO rosa_users (id, github_id, github_login) VALUES ($1, $2, $3)
       ON CONFLICT (github_id) DO UPDATE SET github_login = EXCLUDED.github_login RETURNING id
     ), previous AS (
       DELETE FROM rosa_sessions WHERE token_hash = $6
     )
     INSERT INTO rosa_sessions (token_hash, user_id, expires_at) SELECT $4, id, $5 FROM actor`,
    [randomUUID(), String(identity.data.id), identity.data.login, tokenHash(session),
      new Date(Date.now() + sessionSeconds * 1000), existingToken(request)],
  );
  const response = NextResponse.redirect(new URL(flow.path, config.origin), { status: 303, headers: noStore });
  response.cookies.set(sessionCookie, session, cookieOptions(sessionSeconds));
  clearGithubFlow(response);
  return response;
}

export function clearGithubFlow(response: NextResponse) {
  response.cookies.set(oauthCookie, "", cookieOptions(0));
}

type ActorRow = { id: string; github_id: string | null; github_login: string | null; has_password: boolean };
export async function currentActor(request: CookieSource) {
  const hash = existingToken(request);
  if (!hash) return null;
  const { rows } = await database().query<ActorRow>(
    `SELECT u.id, u.github_id, u.github_login, EXISTS(SELECT 1 FROM rosa_credentials c WHERE c.user_id=u.id) AS has_password FROM rosa_sessions s
     JOIN rosa_users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hash],
  );
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, githubLogin: row.github_login, githubId: row.github_id, hasPassword: row.has_password, moderator: moderatorFor(row.github_id, row.id) };
}

export async function requireActor(request: NextRequest) {
  if (request.method !== "GET") assertSameOrigin(request);
  const actor = await currentActor(request);
  if (!actor) throw new ApiFailure(401, "LOGIN_REQUIRED", "Войдите в кабинет исполнителя.");
  return actor;
}

export async function logout(request: NextRequest) {
  assertSameOrigin(request);
  const hash = existingToken(request);
  if (hash) await database().query("DELETE FROM rosa_sessions WHERE token_hash = $1", [hash]);
  const response = new NextResponse(null, { status: 204, headers: noStore });
  response.cookies.set(sessionCookie, "", cookieOptions(0));
  return response;
}

export function newSession() {
  const token = randomToken();
  return {
    hash: tokenHash(token),
    expires: new Date(Date.now() + sessionSeconds * 1000),
    setCookie(response: NextResponse) {
      response.cookies.set(sessionCookie, token, cookieOptions(sessionSeconds));
      clearGithubFlow(response);
    },
  };
}

export function moderatorFor(githubId: string | null, id: string) {
  if (process.env.MARKETPLACE_MODERATOR_UUIDS?.split(",").some(value => value.trim() === id)) return true;
  return !!githubId && !!process.env.MARKETPLACE_MODERATOR_IDS?.split(",").some(value => value.trim() === githubId);
}
