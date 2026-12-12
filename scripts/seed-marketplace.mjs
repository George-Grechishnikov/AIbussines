import pg from 'pg';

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
const fixtures = [
  ['Линия ответа', 'studio', 6, 94000, 25, 'Настраиваем приём обращений и маршрутизацию заявок в CRM.',
    ['requests'], ['CRM', 'NLP', 'Python'], ['CRM', '1C', 'Битрикс24'],
    [['retail', 'requests', 'timeReduction', 52], ['medicine', 'requests', 'automationRate', 68]]],
  ['Окно заявок', 'team', 3, 63000, 20, 'Объединяем обращения из магазина и мессенджеров.',
    ['requests'], ['CRM', 'Python'], ['CRM', 'Telegram'], [['ecommerce', 'requests', 'timeReduction', 48, false]]],
  ['Мастер форм', 'individual', 1, 28000, 14, 'Настраиваю формы заявок и выгрузку документов.',
    ['requests', 'documents'], ['CRM', 'Python'], ['CRM', 'Telegram'], []],
  ['Документ плюс', 'integrator', 9, 119000, 38, 'Распознаём счета и передаём документы в учётные системы.',
    ['documents', 'requests'], ['OCR', 'CRM', 'Python'], ['1C', 'CRM', 'ERP'],
    [['finance', 'documents', 'errorRate', 1.4], ['medicine', 'documents', 'timeReduction', 56]]],
  ['Сортировка урожая', 'studio', 5, 135000, 60, 'Контролируем качество продукции на сортировочных линиях.',
    ['inspection'], ['Vision', 'ML'], ['Cameras', 'ERP'], [['agriculture', 'inspection', 'defectRecall', 97]]],
  ['План запасов', 'team', 4, 85000, 29, 'Прогнозируем спрос по истории продаж и остаткам.',
    ['forecasting'], ['ML', 'Python'], ['1C', 'ERP'], [['retail', 'forecasting', 'forecastError', 9]]],
  ['Карта доставки', 'integrator', 8, 118000, 32, 'Планируем рейсы по адресам и временным окнам.',
    ['routing'], ['GIS', 'Python'], ['ERP', 'GPS'], [['logistics', 'routing', 'mileageReduction', 17]]],
  ['Цех контроля', 'team', 4, 98000, 42, 'Находим дефекты изделий по снимкам с конвейера.',
    ['inspection'], ['Vision', 'ML'], ['Cameras'], [['manufacturing', 'inspection', 'defectRecall', 94]]],
];

const client = new pg.Client({ connectionString: url.href });
await client.connect();
try {
  await client.query('BEGIN');
  const { rows } = await client.query('SELECT current_database() AS name, host(inet_server_addr()) AS host');
  if (rows[0].name !== url.pathname.slice(1) || !['127.0.0.1', '::1'].includes(rows[0].host)) {
    throw new Error('Подключение не соответствует локальной базе.');
  }
  await client.query('SELECT pg_advisory_xact_lock(752062325)');
  for (const [index, fixture] of fixtures.entries()) {
    const [label, format, availablePeople, setupPrice, deliveryDays, summary, tasks, skills, integrations, cases] = fixture;
    const owner = '405ca441-ef4c-4bd0-a312-' + String(index + 1).padStart(12, '0');
    const name = 'Демо · ' + label;
    const existing = await client.query(`SELECT p.review_note AS marker, p.details->>'name' AS name,
        u.github_id, c.user_id AS credentials FROM rosa_users u
        LEFT JOIN marketplace_profiles p ON p.user_id=u.id LEFT JOIN rosa_credentials c ON c.user_id=u.id
        WHERE u.id=$1 FOR UPDATE OF u`, [owner]);
    const old = existing.rows[0];
    if (old && (old.marker !== marker || old.name !== name || old.github_id || old.credentials)) {
      throw new Error('Идентификатор занят данными вне демонстрационного набора.');
    }
    if (clear) {
      if (!old) continue;
      await client.query('DELETE FROM marketplace_cases WHERE user_id=$1 AND review_note=$2', [owner, marker]);
      await client.query('DELETE FROM marketplace_profiles WHERE user_id=$1 AND review_note=$2', [owner, marker]);
      await client.query('DELETE FROM rosa_users WHERE id=$1', [owner]);
      continue;
    }
    if (old) continue;
    await client.query('INSERT INTO rosa_users (id) VALUES ($1)', [owner]);
    const profile = { name, summary: 'Вымышленный пример. ' + summary, format, strategies:['ai','automation'],
      tasks, skills, integrations, availablePeople, setupPrice, deliveryDays, support:true };
    await client.query(`INSERT INTO marketplace_profiles (user_id,details,status,review_note)
      VALUES ($1,$2,'published',$3)`, [owner, profile, marker]);
    for (const [i, [industry,task,metric,percent,kpi=true]] of cases.entries()) {
      const details = { title:name, industry, task, contribution:summary, result:{metric,percent},
        evidenceUrls:['https://example.invalid/demo'] };
      const id = '405ca441-ef4c-4bd0-b' + String(i).padStart(3,'0') + '-' + owner.slice(-12);
      await client.query(`INSERT INTO marketplace_cases
        (id,user_id,details,status,experience_verified,kpi_verified,review_note)
        VALUES ($1,$2,$3,'approved',true,$4,$5)`, [id,owner,details,kpi,marker]);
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
