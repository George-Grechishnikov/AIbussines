import 'server-only';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Company, Member, SavedReport, WorkspaceResponse } from '@/shared/workspace';
import { db } from './account';
import { runAnalysis } from './analysis';
import { ApiFailure } from './http';
import { analysisInputSchema, projectProfileSchema } from './schemas';

const id = z.string().trim().min(1).max(128);
const attributes = {
  name: z.string().trim().min(1).max(150),
  industry: z.string().trim().max(150).default(''),
};

export const workspaceCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('create'), ...attributes }),
  z.strictObject({ action: z.literal('update'), companyId: id, ...attributes }),
  z.strictObject({
    action: z.literal('save'), companyId: id, processId: id.optional(), requestId: id,
    input: analysisInputSchema, project: projectProfileSchema.optional(),
  }),
  z.strictObject({
    action: z.literal('invite'), companyId: id, role: z.enum(['editor', 'viewer']),
    email: z.string().trim().toLowerCase().max(254).email(),
  }),
  z.strictObject({ action: z.literal('accept'), token: id }),
  z.strictObject({ action: z.literal('remove'), companyId: id, userId: id }),
]);

type Command = z.infer<typeof workspaceCommand>;
type Changes = Omit<WorkspaceResponse, 'companies'>;
const digest = (text: string) => createHash('sha256').update(text).digest('hex');

function initialize(sql: DatabaseSync) {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, industry TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memberships (
      companyId TEXT REFERENCES companies(id), userId TEXT REFERENCES users(id),
      role TEXT NOT NULL CHECK(role IN ('owner', 'editor', 'viewer')),
      PRIMARY KEY(companyId, userId)
    );
    CREATE INDEX IF NOT EXISTS memberships_by_user ON memberships(userId);
    CREATE TABLE IF NOT EXISTS invitations (
      companyId TEXT REFERENCES companies(id), userId TEXT REFERENCES users(id),
      role TEXT NOT NULL CHECK(role IN ('editor', 'viewer')),
      tokenHash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL,
      PRIMARY KEY(companyId, userId)
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY, companyId TEXT NOT NULL REFERENCES companies(id),
      processId TEXT NOT NULL, version INTEGER NOT NULL, createdAt TEXT NOT NULL,
      authorId TEXT NOT NULL REFERENCES users(id), requestId TEXT NOT NULL,
      fingerprint TEXT NOT NULL, payload TEXT NOT NULL,
      UNIQUE(companyId, processId, version), UNIQUE(authorId, requestId)
    );
  `);
}

function readCompanies(sql: DatabaseSync, userId: string): Company[] {
  const companies = sql.prepare(`
    SELECT c.id, c.name, c.industry, m.role FROM companies c
    JOIN memberships m ON m.companyId=c.id WHERE m.userId=? ORDER BY c.rowid DESC
  `).all(userId) as Pick<Company, 'id' | 'name' | 'industry' | 'role'>[];

  const members = sql.prepare(`
    SELECT u.id, u.name, u.email, m.role FROM users u
    JOIN memberships m ON m.userId=u.id WHERE m.companyId=? ORDER BY m.rowid
  `);
  const reports = sql.prepare('SELECT payload FROM reports WHERE companyId=? ORDER BY rowid DESC');
  return companies.map(company => ({
    ...company,
    members: members.all(company.id) as Member[],
    reports: reports.all(company.id).map(row => JSON.parse(String(row.payload)) as SavedReport),
  }));
}

function deny(): never {
  throw new ApiFailure(403, 'FORBIDDEN', 'Нет доступа к действию в этой компании.');
}

function save(sql: DatabaseSync, userId: string, command: Extract<Command, { action: 'save' }>): Changes {
  const { companyId, requestId, input, project } = command;
  const fingerprint = digest(JSON.stringify(command));
  const previous = sql.prepare('SELECT id, fingerprint FROM reports WHERE authorId=? AND requestId=?')
    .get(userId, requestId);
  if (previous) {
    if (previous.fingerprint !== fingerprint) {
      throw new ApiFailure(409, 'REUSED_REQUEST', 'Этот идентификатор сохранения уже использован для других данных.');
    }
    return { companyId, reportId: String(previous.id) };
  }

  const processId = command.processId ?? randomUUID();
  const last = sql.prepare('SELECT MAX(version) AS version FROM reports WHERE companyId=? AND processId=?')
    .get(companyId, processId);
  if (command.processId && !last?.version) deny();

  // Клиент передаёт только исходные данные. Старые версии сохраняют результат и версию правил ядра.
  const report: SavedReport = {
    id: randomUUID(), processId, version: Number(last?.version ?? 0) + 1,
    createdAt: new Date().toISOString(), input, result: runAnalysis(input), project,
  };
  sql.prepare(`
    INSERT INTO reports(id,companyId,processId,version,createdAt,authorId,requestId,fingerprint,payload)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(report.id, companyId, processId, report.version, report.createdAt, userId, requestId,
    fingerprint, JSON.stringify(report));
  return { companyId, reportId: report.id };
}

function change(sql: DatabaseSync, userId: string, command: Command): Changes {
  const add = sql.prepare('INSERT INTO memberships(companyId,userId,role) VALUES (?,?,?)');
  if (command.action === 'create') {
    const companyId = randomUUID();
    sql.prepare('INSERT INTO companies(id,name,industry) VALUES (?,?,?)').run(companyId, command.name, command.industry);
    add.run(companyId, userId, 'owner');
    return { companyId };
  }
  if (command.action === 'accept') {
    const invitation = sql.prepare(`
      DELETE FROM invitations WHERE tokenHash=? AND userId=? AND expires>? RETURNING companyId, role
    `).get(digest(command.token), userId, Date.now());
    if (!invitation) throw new ApiFailure(403, 'INVALID_INVITE', 'Приглашение недействительно или вы вошли под другой учётной записью.');
    const companyId = String(invitation.companyId);
    add.run(companyId, userId, invitation.role);
    return { companyId };
  }

  const { companyId } = command;
  const membership = sql.prepare('SELECT role FROM memberships WHERE companyId=? AND userId=?');
  const role = membership.get(companyId, userId)?.role;
  if (role !== 'owner' && !(role === 'editor' && command.action === 'save')) deny();

  switch (command.action) {
    case 'save': return save(sql, userId, command);
    case 'update':
      sql.prepare('UPDATE companies SET name=?, industry=? WHERE id=?').run(command.name, command.industry, companyId);
      break;
    case 'invite': {
      const account = sql.prepare('SELECT id FROM users WHERE email=?').get(command.email);
      if (!account) throw new ApiFailure(400, 'UNKNOWN_USER', 'Попросите коллегу сначала зарегистрироваться в Росе.');
      if (membership.get(companyId, account.id)) {
        throw new ApiFailure(409, 'MEMBER_EXISTS', 'Этот пользователь уже входит в команду.');
      }
      const token = randomBytes(32).toString('base64url');
      const expires = Date.now() + 24 * 60 * 60 * 1000;
      sql.prepare('DELETE FROM invitations WHERE expires<=?').run(Date.now());
      sql.prepare(`
        INSERT INTO invitations(companyId,userId,role,tokenHash,expires) VALUES (?,?,?,?,?)
        ON CONFLICT(companyId,userId) DO UPDATE SET role=excluded.role,tokenHash=excluded.tokenHash,expires=excluded.expires
      `).run(companyId, account.id, command.role, digest(token), expires);
      return { companyId, token };
    }
    case 'remove': {
      if (command.userId === userId) deny();
      const removed = sql.prepare("DELETE FROM memberships WHERE companyId=? AND userId=? AND role!='owner'")
        .run(companyId, command.userId);
      const revoked = sql.prepare('DELETE FROM invitations WHERE companyId=? AND userId=?').run(companyId, command.userId);
      if (!removed.changes && !revoked.changes) deny();
      break;
    }
  }
  return { companyId };
}

// Синхронная транзакция защищает и проверку прав, и последовательную нумерацию версий.
export function workspace(userId: string, command?: Command): WorkspaceResponse {
  const sql = db();
  initialize(sql);
  sql.exec(command ? 'BEGIN IMMEDIATE' : 'BEGIN');
  try {
    const changes = command ? change(sql, userId, command) : {};
    const companies = readCompanies(sql, userId);
    sql.exec('COMMIT');
    return { companies, ...changes };
  } catch (error) {
    sql.exec('ROLLBACK');
    throw error;
  }
}
