import 'server-only';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { CaseRecord } from '@/shared/marketplace';
import type { Review, ReviewList } from '@/shared/reviews';
import { ApiFailure } from '@/server/http';
import { caseSchema } from '@/shared/developer-schema';
import { database } from './db';

const caseColumns = 'id, details, status, revision, review_note AS "reviewNote", experience_verified AS "experienceVerified", kpi_verified AS "kpiVerified"';
const reviewQuery = `
  SELECT r.id, r.case_id AS "caseId", r.review_revision AS "reviewRevision",
         r.amount_minor AS "amountMinor", r.currency,
         p.external_id AS "paymentId", p.status AS "paymentStatus"
  FROM marketplace_reviews r
  JOIN marketplace_cases c ON c.id = r.case_id
  JOIN LATERAL (
    SELECT external_id, status FROM marketplace_review_payments WHERE review_id = r.id
    ORDER BY created_at DESC LIMIT 1
  ) p ON true
  WHERE c.user_id = $1 AND (r.completed_at IS NULL OR (c.status = 'approved' AND r.review_revision = c.revision - 1))`;

function config() {
  const amountMinor = Number(process.env.ROSA_TEST_AMOUNT_MINOR ?? 10000);
  const valid = Number.isSafeInteger(amountMinor) && amountMinor > 0 && amountMinor <= 2147483647;
  return {
    amountMinor: valid ? amountMinor : 0,
    currency: 'RUB' as const,
    testMode: valid && process.env.NODE_ENV !== 'production' && process.env.ROSA_TEST_PAYMENTS !== 'false',
  };
}

function conflict() {
  return new ApiFailure(409, 'REVISION_CONFLICT', 'Кейс или платёж изменился. Обновите данные.');
}

export async function listReviews(owner: string): Promise<ReviewList> {
  const { rows } = await database().query<Review>(reviewQuery, [owner]);
  return { reviews: rows, ...config() };
}

async function withCase<T>(owner: string, id: string, fn: (client: PoolClient, item: CaseRecord, review?: Review) => Promise<T>) {
  const client = await database().connect();
  try {
    await client.query('BEGIN');
    const item = (await client.query<CaseRecord>(
      `SELECT ${caseColumns} FROM marketplace_cases WHERE user_id = $1 AND id = $2 FOR UPDATE`, [owner, id],
    )).rows[0];
    if (!item) throw conflict();
    if (!caseSchema.safeParse(item.details).success) throw new ApiFailure(422, 'NO_EVIDENCE', 'Добавьте материалы для проверки.');
    const review = (await client.query<Review>(reviewQuery + ' AND r.case_id = $2', [owner, id])).rows[0];
    const result = await fn(client, item, review);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

function ensureDraft(item: CaseRecord, revision: number) {
  if (item.status !== 'draft' || item.revision !== revision) throw conflict();
}

function testMode() {
  const options = config();
  if (!options.testMode) throw new ApiFailure(503, 'PAYMENT_UNAVAILABLE', 'Оплата пока недоступна.');
  return options;
}

export function startReview(owner: string, id: string, revision: number) {
  const options = testMode();
  return withCase(owner, id, async (db, item, existing) => {
    ensureDraft(item, revision);
    const reviewId = existing?.id ?? randomUUID();
    const amount = existing?.amountMinor ?? options.amountMinor;
    if (existing?.paymentStatus === 'paid') return existing;
    if (!existing) {
      await db.query(`INSERT INTO marketplace_reviews(id, case_id, review_revision, amount_minor, currency)
        VALUES ($1, $2, $3, $4, 'RUB')`, [reviewId, id, revision, amount]);
    } else if (existing.reviewRevision !== revision) {
      await db.query('UPDATE marketplace_reviews SET review_revision=$2 WHERE id=$1', [reviewId, revision]);
    }
    if (existing?.paymentStatus !== 'pending') {
      await db.query(`INSERT INTO marketplace_review_payments(external_id, review_id, provider, amount_minor, currency)
        VALUES ($1, $2, 'test', $3, 'RUB')`, [randomUUID(), reviewId, amount]);
    }
    return (await db.query<Review>(reviewQuery + ' AND r.id=$2', [owner, reviewId])).rows[0]!;
  });
}

async function enqueue(db: PoolClient, item: CaseRecord, review: Review) {
  const pending = (await db.query<CaseRecord>(`UPDATE marketplace_cases SET status='pending', revision=revision+1,
    review_note=NULL, reviewed_by=NULL, updated_at=now() WHERE id=$1 RETURNING ${caseColumns}`, [item.id])).rows[0]!;
  await db.query('UPDATE marketplace_reviews SET review_revision=$2, paid_at=COALESCE(paid_at,now()) WHERE id=$1',
    [review.id, pending.revision]);
  return pending;
}

export function submitCorrection(owner: string, id: string, revision: number) {
  return withCase(owner, id, async (db, item, review) => {
    ensureDraft(item, revision);
    if (review?.paymentStatus !== 'paid') throw new ApiFailure(402, 'PAYMENT_REQUIRED', 'Сначала оплатите проверку кейса.');
    return enqueue(db, item, review);
  });
}

type Outcome = Exclude<Review['paymentStatus'], 'pending'>;

// Тестовый эквайринг. Итог выбирается в симуляторе, реквизиты заказа берутся только из БД.
export function simulatePayment(owner: string, id: string, revision: number, paymentId: string, outcome: Outcome) {
  testMode();
  return withCase(owner, id, async (db, item, review) => {
    if (!review || review.paymentId !== paymentId) throw conflict();
    if (review.paymentStatus === outcome) return { review, case: item };
    ensureDraft(item, revision);
    if (review.reviewRevision !== revision || review.paymentStatus !== 'pending') throw conflict();
    const payment = await db.query(`UPDATE marketplace_review_payments SET status=$5, resolved_at=now()
      WHERE external_id=$1 AND review_id=$2 AND amount_minor=$3 AND currency=$4 AND provider='test' AND status='pending'`,
      [paymentId, review.id, review.amountMinor, review.currency, outcome]);
    if (payment.rowCount !== 1) throw conflict();
    const updated = outcome === 'paid' ? await enqueue(db, item, review) : item;
    return { review: { ...review, reviewRevision: updated.revision, paymentStatus: outcome }, case: updated };
  });
}
