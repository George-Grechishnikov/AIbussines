import 'server-only';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { chmodSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ApiFailure } from './http';

export type Account = { id: string; email: string; name: string };
type Credentials = Account & { salt: string; hash: string };

let connection: DatabaseSync | undefined;
let currentPath = '';

export function db(): DatabaseSync {
  const path = process.env.ROSA_DB || join(homedir(), '.rosa', 'accounts.sqlite');
  if (currentPath === path && connection?.isOpen) return connection;
  if (connection?.isOpen) connection.close();
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(path);
  try {
    if (path !== ':memory:') chmodSync(path, 0o600);
    database.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        salt TEXT NOT NULL,
        hash TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
    `);
  } catch (error) {
    database.close();
    throw error;
  }
  connection = database;
  currentPath = path;
  return database;
}

export function sameOrigin(request: Request): boolean {
  const url = new URL(request.url);
  // Next может указать localhost в URL при обращении через 127.0.0.1.
  const host = request.headers.get('host') ?? url.host;
  return request.headers.get('origin') === url.protocol + '//' + host
    && request.headers.get('sec-fetch-site') !== 'cross-site';
}

const cookieName = 'rosa_session';
const lifetimeSeconds = 7 * 24 * 60 * 60;

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function sessionId(request: Request) {
  const cookie = (request.headers.get('cookie') ?? '').split(';')
    .map(value => value.trim()).find(value => value.startsWith(cookieName + '='));
  const token = cookie?.slice(cookieName.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : null;
}

export function user(request: Request): Account | null {
  const id = sessionId(request);
  if (!id) return null;
  const row = db().prepare(`
    SELECT u.id, u.email, u.name FROM users u JOIN sessions s ON s.user_id = u.id
    WHERE s.token = ? AND s.expires > ?
  `).get(id, Date.now());
  return row ? { id: String(row.id), email: String(row.email), name: String(row.name) } : null;
}

// При смене пользователя старый сеанс этого браузера больше не действует.
// В базе лежит только отпечаток ключа, который получает браузер.
export function setSession(request: Request, account: Account | null) {
  const previous = sessionId(request);
  const token = account ? randomBytes(32).toString('hex') : '';
  const database = db();
  database.prepare('DELETE FROM sessions WHERE token = ? OR expires <= ?').run(previous, Date.now());
  if (account) {
    database.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)')
      .run(digest(token), account.id, Date.now() + lifetimeSeconds * 1000);
  }
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
    (account ? lifetimeSeconds : 0) + secure;
}

const attempts = new Map<string, { count: number; until: number }>();
let pending = 0;
function limit(key: string, maximum: number) {
  const now = Date.now();
  for (const [id, bucket] of attempts) if (bucket.until <= now) attempts.delete(id);
  const bucket = attempts.get(key) ?? { count: 0, until: now + 60_000 };
  if (++bucket.count > maximum || attempts.size >= 4096 || pending >= 4) {
    throw new ApiFailure(429, 'LIMIT', 'Слишком много попыток. Попробуйте через минуту.');
  }
  attempts.set(key, bucket);
}

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function authenticate(request: Request, email: string, password: string, name?: string): Promise<Account> {
  const ip = process.env.TRUST_PROXY === 'true' ? request.headers.get('x-real-ip') : null;
  limit('ip:' + (ip || 'shared'), 60);
  limit('email:' + email, 12);
  const database = db();
  const existing = database.prepare('SELECT * FROM users WHERE email = ?').get(email) as Credentials | undefined;
  const salt = existing?.salt ?? randomBytes(16).toString('hex');
  // Одинаковая вычислительная работа и для неизвестного адреса.
  pending++;
  let hash: Buffer;
  try { hash = await derive(password, salt); }
  finally { pending--; }
  if (name !== undefined) {
    const id = randomUUID();
    const result = database.prepare(`
      INSERT INTO users (id, email, name, salt, hash) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(email) DO NOTHING
    `).run(id, email, name, salt, hash.toString('hex'));
    if (!result.changes) throw new ApiFailure(409, 'DUPLICATE', 'Эта почта уже зарегистрирована. Войдите в кабинет.');
    return { id, email, name };
  }
  if (!existing || !timingSafeEqual(hash, Buffer.from(existing.hash, 'hex'))) {
    throw new ApiFailure(401, 'INVALID_LOGIN', 'Неверная почта или пароль.');
  }
  return { id: existing.id, email, name: existing.name };
}
