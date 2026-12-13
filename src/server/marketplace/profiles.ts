import "server-only";
import { randomUUID } from "node:crypto";
import type { CaseRecord, DeveloperCase, DeveloperProfile, ProfileRecord, ReviewRequest } from "@/shared/marketplace";
import { demoModerationDelayMs, type DemoModerationMode } from "@/shared/marketplace";
import type { Contractor, ContractorCase } from "@/shared/matching";
import { ApiFailure } from "@/server/http";
import { submitCorrection } from "./reviews";
import { database } from "./db";

// Старые профили могут содержать ссылку для связи. Не отдаём её даже при смене статуса.
const profileColumns = `user_id AS id, details - 'contactUrl' AS details, status, revision, review_note AS "reviewNote"`;
const caseColumns = 'id, details, status, revision, review_note AS "reviewNote", experience_verified AS "experienceVerified", kpi_verified AS "kpiVerified"';

function conflict() {
  return new ApiFailure(409, "REVISION_CONFLICT", "Запись изменилась или действие недоступно. Обновите данные.");
}
function changed<T>(rows: T[]) {
  if (!rows.length) throw conflict();
  return rows[0]!;
}

const loopback = ["localhost", "127.0.0.1", "[::1]"];

export function demoModeration(): { mode: DemoModerationMode; databaseName: string } | null {
  if (process.env.NODE_ENV !== "development") return null;
  const url = URL.parse(process.env.DATABASE_URL ?? "");
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol)) return null;
  const databaseName = url.pathname.slice(1);
  if (!/^rosa_[a-z0-9_]+$/.test(databaseName)) return null;
  if (process.env.ROSA_LOCAL_DEMO_MODERATION === "true") {
    const origin = URL.parse(process.env.ROSA_APP_ORIGIN ?? "");
    if (!origin || !["http:", "https:"].includes(origin.protocol) || !loopback.includes(origin.hostname)) return null;
    if ([...url.searchParams.keys()].some(key => !["host", "port", "user"].includes(key))) return null;
    const hosts = url.searchParams.getAll("host");
    const local = hosts.length === 0 ? loopback.includes(url.hostname)
      : hosts.length === 1 && hosts[0].startsWith("/");
    return local ? { mode: "local", databaseName } : null;
  }
  return loopback.includes(url.hostname) && !url.search && databaseName.endsWith("local")
    ? { mode: "tagged", databaseName } : null;
}

export async function getProfile(owner: string) {
  // Демо завершается при чтении, даже если страницу перезагрузили.
  // Смена статуса или версии после отправки отменяет прежнюю проверку.
  const demo = demoModeration();
  if (demo) {
    const { rows } = await database().query<ProfileRecord>(
      `UPDATE marketplace_profiles AS p
       SET status = 'published', revision = p.revision + 1, updated_at = now(),
           reviewed_by = NULL, review_note = 'Демонстрационная модерация'
       WHERE p.user_id = $1 AND p.status = 'pending'
         AND ($2::boolean OR p.details->>'name' LIKE 'Демо · %')
         AND p.updated_at <= now() - $3::integer * interval '1 millisecond'
         AND p.revision = (SELECT revision FROM marketplace_profiles WHERE user_id = $1)
         AND current_database() = $4
         AND (inet_server_addr() IS NULL OR inet_server_addr() <<= '127.0.0.0/8'::inet OR inet_server_addr() = '::1'::inet)
       RETURNING ${profileColumns}`, [owner, demo.mode === "local", demoModerationDelayMs, demo.databaseName],
    );
    if (rows[0]) return rows[0];
  }
  const { rows } = await database().query<ProfileRecord>(
    `SELECT ${profileColumns} FROM marketplace_profiles WHERE user_id = $1`, [owner],
  );
  return rows[0] ?? null;
}

export async function saveProfile(owner: string, details: DeveloperProfile, revision: number | null) {
  const db = database();
  if (revision === null) {
    const { rows } = await db.query<ProfileRecord>(
      `INSERT INTO marketplace_profiles (user_id, details) VALUES ($1, $2)
       ON CONFLICT (user_id) DO NOTHING RETURNING ${profileColumns}`, [owner, details],
    );
    return changed(rows);
  }
  const { rows } = await db.query<ProfileRecord>(
    `UPDATE marketplace_profiles SET details = $2, status = 'draft', revision = revision + 1,
       reviewed_by = NULL, review_note = NULL, updated_at = now()
     WHERE user_id = $1 AND revision = $3 RETURNING ${profileColumns}`, [owner, details, revision],
  );
  return changed(rows);
}

export async function changeProfileStatus(owner: string, action: "submit" | "pause", revision: number) {
  const status = action === "submit" ? "pending" : "paused";
  const allowed = action === "submit" ? ["draft", "rejected", "paused"] : ["published", "pending"];
  const { rows } = await database().query<ProfileRecord>(
    `UPDATE marketplace_profiles SET status = $3, revision = revision + 1,
       reviewed_by = NULL, review_note = NULL, updated_at = now()
     WHERE user_id = $1 AND revision = $2 AND status = ANY($4::text[]) RETURNING ${profileColumns}`,
    [owner, revision, status, allowed],
  );
  return changed(rows);
}

export async function listCases(owner: string) {
  const { rows } = await database().query<CaseRecord>(
    `SELECT ${caseColumns} FROM marketplace_cases WHERE user_id = $1 ORDER BY updated_at DESC, id`, [owner],
  );
  return rows;
}

export async function addCase(owner: string, details: DeveloperCase) {
  const { rows } = await database().query<CaseRecord>(
    `INSERT INTO marketplace_cases (id, user_id, details)
     SELECT $1, user_id, $3 FROM marketplace_profiles WHERE user_id = $2
     RETURNING ${caseColumns}`, [randomUUID(), owner, details],
  );
  if (!rows.length) throw new ApiFailure(409, "PROFILE_REQUIRED", "Сначала создайте профиль исполнителя.");
  return rows[0]!;
}

export async function editCase(owner: string, id: string, revision: number, details: DeveloperCase) {
  const { rows } = await database().query<CaseRecord>(
    `UPDATE marketplace_cases SET details = $4, status = 'draft', revision = revision + 1,
       experience_verified = false, kpi_verified = false, reviewed_by = NULL, review_note = NULL, updated_at = now()
     WHERE id = $1 AND user_id = $2 AND revision = $3 RETURNING ${caseColumns}`,
    [id, owner, revision, details],
  );
  return changed(rows);
}

export async function changeCaseStatus(owner: string, id: string, revision: number, action: "submit" | "withdraw") {
  if (action === "submit") return submitCorrection(owner, id, revision);
  const status = "draft";
  const allowed = ["pending", "approved", "rejected"];
  const { rows } = await database().query<CaseRecord>(
    `UPDATE marketplace_cases SET status = $4, revision = revision + 1,
       experience_verified = false, kpi_verified = false, reviewed_by = NULL, review_note = NULL, updated_at = now()
     WHERE id = $1 AND user_id = $2 AND revision = $3 AND status = ANY($5::text[]) RETURNING ${caseColumns}`,
    [id, owner, revision, status, allowed],
  );
  return changed(rows);
}

export async function moderationQueue() {
  const db = database();
  const [profiles, cases] = await Promise.all([
    db.query<ProfileRecord>(`SELECT ${profileColumns} FROM marketplace_profiles WHERE status = 'pending' ORDER BY updated_at, user_id LIMIT 100`),
    db.query<CaseRecord & { profileId: string }>(
      `SELECT ${caseColumns}, user_id AS "profileId" FROM marketplace_cases WHERE status = 'pending' ORDER BY updated_at, id LIMIT 100`,
    ),
  ]);
  return { profiles: profiles.rows, cases: cases.rows };
}

export async function moderate(reviewer: string, decision: ReviewRequest) {
  const db = database();
  const { id, revision, approve, note } = decision;
  if (decision.kind === "profile") {
    const { rows } = await db.query<ProfileRecord>(
      `UPDATE marketplace_profiles SET status = $4, revision = revision + 1, reviewed_by = $3,
         review_note = $5, updated_at = now()
       WHERE user_id = $1 AND revision = $2 AND user_id <> $3 AND status = 'pending' RETURNING ${profileColumns}`,
      [id, revision, reviewer, approve ? "published" : "rejected", note ?? null],
    );
    return { kind: decision.kind, profile: changed(rows) };
  }

  const { rows } = await db.query<CaseRecord>(
    `UPDATE marketplace_cases SET status = $4, revision = revision + 1, reviewed_by = $3, review_note = $5,
       experience_verified = $6, kpi_verified = $7, updated_at = now()
     WHERE id = $1 AND revision = $2 AND user_id <> $3 AND status = 'pending'
       AND (NOT $7::boolean OR details->'result' <> 'null'::jsonb)
     RETURNING ${caseColumns}`,
    [id, revision, reviewer, approve ? "approved" : "rejected", note ?? null, decision.experienceVerified, decision.kpiVerified],
  );
  return { kind: decision.kind, case: changed(rows) };
}

export async function marketplaceCandidates(): Promise<(Contractor & Pick<DeveloperProfile, "summary">)[]> {
  const { rows } = await database().query<{ id: string; details: DeveloperProfile; cases: ContractorCase[] }>(
    `SELECT p.user_id AS id, p.details - 'contactUrl' AS details, COALESCE((
       SELECT jsonb_agg(jsonb_build_object(
         'industry', c.details->'industry', 'task', c.details->'task', 'result', c.details->'result',
         'verified', c.kpi_verified, 'experienceVerified', c.experience_verified
       ) ORDER BY c.id)
       FROM marketplace_cases c WHERE c.user_id = p.user_id AND c.status = 'approved'
     ), '[]'::jsonb) AS cases
     FROM marketplace_profiles p WHERE p.status = 'published'`,
  );
  // Marketplace project outcomes are counted only after a real pilot acceptance workflow exists.
  return rows.map(({ id, details, cases }) => ({ ...details, id, cases, completed: 0, onTime: 0, successful: 0 }));
}
