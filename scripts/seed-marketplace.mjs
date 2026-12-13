import pg from 'pg';
import { fixtures } from './demo-catalog.ts';

const url = new URL(process.env.DATABASE_URL);
const args = process.argv.slice(2);
if (args.length > 1 || (args.length && args[0] !== '--clear')) throw new Error('Допустимый параметр — --clear.');
const clear = args[0] === '--clear';
if (process.env.NODE_ENV === 'production' || !['postgres:', 'postgresql:'].includes(url.protocol)
    || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.search
    || !/^\/rosa_[a-z0-9_]*(local|demo|test)$/.test(url.pathname)) {
  throw new Error('Разрешена только локальная база rosa_*local, rosa_*demo или rosa_*test вне production.');
}

const marker = 'rosa-demo-seed-v1';
const client = new pg.Client({ connectionString: url.href });
await client.connect();
try {
  await client.query('BEGIN');
  const { rows } = await client.query('SELECT current_database() AS name, host(inet_server_addr()) AS host');
  if (rows[0].name !== url.pathname.slice(1) || !['127.0.0.1', '::1'].includes(rows[0].host)) {
    throw new Error('Подключение не соответствует локальной базе.');
  }
  await client.query('SELECT pg_advisory_xact_lock(752062325)');
  const amount = Number(process.env.ROSA_TEST_AMOUNT_MINOR ?? 10000);
  for (const { owner, profile, cases } of fixtures) {
    const existing = await client.query(`SELECT p.review_note AS marker, p.details->>'name' AS name,
        u.github_id, c.user_id AS credentials FROM rosa_users u
        LEFT JOIN marketplace_profiles p ON p.user_id=u.id LEFT JOIN rosa_credentials c ON c.user_id=u.id
        WHERE u.id=$1 FOR UPDATE OF u`, [owner]);
    const old = existing.rows[0];
    if (old && (old.marker !== marker || old.name !== profile.name || old.github_id || old.credentials)) {
      throw new Error('Идентификатор занят данными вне демонстрационного набора.');
    }
    if (clear) {
      if (!old) continue;
      await client.query('DELETE FROM marketplace_cases WHERE user_id=$1 AND review_note=$2', [owner, marker]);
      await client.query('DELETE FROM marketplace_profiles WHERE user_id=$1 AND review_note=$2', [owner, marker]);
      await client.query('DELETE FROM rosa_users WHERE id=$1', [owner]);
      continue;
    }
    if (!old) await client.query('INSERT INTO rosa_users (id) VALUES ($1)', [owner]);
    await client.query(`INSERT INTO marketplace_profiles (user_id,details,status,review_note)
      VALUES ($1,$2,'published',$3)
      ON CONFLICT (user_id) DO UPDATE SET details=excluded.details, status='published'
      WHERE marketplace_profiles.review_note=$3`, [owner, profile, marker]);
    for (const [i, { details, experience, kpi }] of cases.entries()) {
      const id = '405ca441-ef4c-4bd0-b' + String(i).padStart(3,'0') + '-' + owner.slice(-12);
      const saved = await client.query(`INSERT INTO marketplace_cases
        (id,user_id,details,status,experience_verified,kpi_verified,review_note,revision)
        VALUES ($1,$2,$3,'approved',$4,$5,$6,2)
        ON CONFLICT (id) DO UPDATE SET details=excluded.details, status='approved',
          experience_verified=excluded.experience_verified, kpi_verified=excluded.kpi_verified, revision=2
        WHERE marketplace_cases.user_id=$2 AND marketplace_cases.review_note=$6`,
        [id, owner, details, experience, kpi, marker]);
      if (!saved.rowCount) throw new Error('Идентификатор кейса занят вне демонстрационного набора.');
      if (!experience) continue;
      // Для каждой проверки отдельная оплаченная тестовая заявка. Провайдер не вызывается.
      const reviewId = id.replace('-b', '-c');
      const paymentId = id.replace('-b', '-d');
      await client.query(`INSERT INTO marketplace_reviews
        (id,case_id,review_revision,amount_minor,currency,paid_at,completed_at)
        VALUES ($1,$2,1,$3,'RUB',now(),now()) ON CONFLICT (id) DO NOTHING`, [reviewId, id, amount]);
      await client.query(`INSERT INTO marketplace_review_payments
        (external_id,review_id,provider,amount_minor,currency,status,resolved_at)
        VALUES ($1,$2,'test',$3,'RUB','paid',now()) ON CONFLICT (external_id) DO NOTHING`,
        [paymentId, reviewId, amount]);
    }
  }
  await client.query('COMMIT');
  console.log(clear ? 'Демонстрационные профили удалены.' : 'Демо-профилей в наборе: ' + fixtures.length);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
