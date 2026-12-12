import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiFailure, errorResponse, json, parseRequest } from "@/server/http";
import { assertSameOrigin, existingToken, moderatorFor, newSession } from "@/server/marketplace/auth";
import { database } from "@/server/marketplace/db";
import type { MarketplaceSession } from "@/shared/marketplace";

export const runtime = "nodejs";

const credentials = z.strictObject({
  action: z.enum(["register", "login", "attach"]),
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(8).max(128),
});

type Identity = { id: string; github_id: string | null; github_login: string | null };
type Login = Identity & { salt: Buffer; password_hash: Buffer };

const attempts = new Map<string, { count: number; until: number }>();
let pending = 0;
function limit(key: string, maximum: number) {
  const now = Date.now();
  for (const [id, bucket] of attempts) if (bucket.until <= now) attempts.delete(id);
  const bucket = attempts.get(key) ?? { count: 0, until: now + 60_000 };
  if (++bucket.count > maximum || attempts.size >= 4096 || pending >= 4) {
    throw new ApiFailure(429, "LIMIT", "Слишком много попыток. Попробуйте через минуту.");
  }
  attempts.set(key, bucket);
}

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { action, email, password } = await parseRequest(request, credentials);
    const ip = process.env.TRUST_PROXY === "true" ? request.headers.get("x-real-ip") : null;
    limit("ip:" + (ip || "shared"), 60);
    limit("email:" + email, 12);
    const db = database();
    const previous = existingToken(request);
    if (action === "attach" && !previous) throw new ApiFailure(401, "LOGIN_REQUIRED", "Войдите через GitHub.");
    const session = newSession();
    const expiry = session.expires;
    let actor: Identity;
    pending++;
    try {
      if (action === "login") {
        const { rows } = await db.query<Login>(
          `SELECT u.id, u.github_id, u.github_login, c.salt, c.password_hash
           FROM rosa_credentials c JOIN rosa_users u ON u.id=c.user_id WHERE c.email=$1`, [email]);
        const hash = await derive(password, rows[0]?.salt ?? randomBytes(16));
        if (!rows[0] || !timingSafeEqual(hash, rows[0].password_hash)) {
          throw new ApiFailure(401, "INVALID_LOGIN", "Неверная почта или пароль.");
        }
        actor = rows[0];
        await db.query(
          `WITH old AS (DELETE FROM rosa_sessions WHERE token_hash=$1)
           INSERT INTO rosa_sessions(token_hash,user_id,expires_at) VALUES ($2,$3,$4)`,
          [previous, session.hash, actor.id, expiry]);
      } else {
        const salt = randomBytes(16);
        const hash = await derive(password, salt);
        // Select the existing OAuth owner by the still-valid session or create a fresh UUID.
        const { rows } = await db.query<Identity>(
          `WITH owner AS (
             INSERT INTO rosa_users(id) SELECT $1::uuid WHERE $2 = 'register'
             RETURNING id, github_id, github_login
           ), actor AS (
             SELECT * FROM owner UNION ALL
             SELECT u.id, u.github_id, u.github_login FROM rosa_users u
             JOIN rosa_sessions s ON s.user_id=u.id WHERE $2 = 'attach'
               AND s.token_hash=$3 AND s.expires_at>now() AND u.github_id IS NOT NULL
           ), saved AS (
             INSERT INTO rosa_credentials(user_id,email,salt,password_hash)
             SELECT id,$4,$5,$6 FROM actor RETURNING user_id
           ), old AS (
             DELETE FROM rosa_sessions WHERE token_hash=$3 AND EXISTS(SELECT 1 FROM saved)
           ), issued AS (
             INSERT INTO rosa_sessions(token_hash,user_id,expires_at)
             SELECT $7,user_id,$8 FROM saved RETURNING user_id
           ) SELECT actor.* FROM actor JOIN issued ON issued.user_id=actor.id`,
          [randomUUID(), action, previous, email, salt, hash, session.hash, expiry]);
        if (!rows[0]) throw new ApiFailure(401, "LOGIN_REQUIRED", "Сначала войдите через GitHub.");
        actor = rows[0];
      }
    } finally { pending--; }
    const response = json<MarketplaceSession>({ user: {
      id: actor.id, githubLogin: actor.github_login, moderator: moderatorFor(actor.github_id, actor.id), hasPassword: true,
    } });
    session.setCookie(response);
    return response;
  } catch (error) {
    if ((error as {code?:string}).code === "23505") {
      return errorResponse(new ApiFailure(409, "DUPLICATE", "Эта почта или учётная запись уже используется."));
    }
    return errorResponse(error);
  }
}
