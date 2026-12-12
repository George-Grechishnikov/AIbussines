import "server-only";
import { z } from "zod";
import { ApiFailure, readJsonBody } from "@/server/http";
import { database } from "./db";

const sourceSchema = z.object({
  details: z.object({ evidenceUrls: z.array(z.string()) }),
  github_id: z.string().nullable(),
});

export function githubEvidencePath(raw: string) {
  const url = new URL(raw);
  if (url.origin !== "https://github.com" || url.username || url.password) return null;
  const match = /^\/([\w-]+)\/([\w.-]+)(?:\/pull\/([1-9]\d{0,11}))?\/?$/.exec(url.pathname);
  if (!match) return null;
  const [, owner, repo, pull] = match;
  const path = `/repos/${encodeURIComponent(owner!)}/${encodeURIComponent(repo!)}`;
  return pull ? { kind: "pull" as const, path: `${path}/pulls/${pull}` } : { kind: "repository" as const, path };
}

const githubAccount = z.object({ id: z.int().positive(), login: z.string().max(100) });
const pullSchema = z.object({ user: githubAccount.nullable(), merged: z.boolean() });
const repositorySchema = z.object({ owner: githubAccount, private: z.literal(false) });

export async function inspectGithubEvidence(reviewer: string, caseId: string, linkIndex: number) {
  const { rows } = await database().query(
    `SELECT c.details, u.github_id FROM marketplace_cases c JOIN rosa_users u ON u.id = c.user_id
     WHERE c.id = $1 AND c.status = 'pending' AND c.user_id <> $2`, [caseId, reviewer],
  );
  const source = sourceSchema.safeParse(rows[0]);
  const url = source.success && source.data.details.evidenceUrls[linkIndex];
  if (!source.success || !url) throw new ApiFailure(404, "EVIDENCE_NOT_FOUND", "Ссылка кейса не найдена.");

  const reference = githubEvidencePath(url);
  if (!reference) throw new ApiFailure(422, "GITHUB_LINK_REQUIRED", "Укажите публичный репозиторий GitHub или конкретный PR.");
  let evidence: unknown;
  try {
    const response = await fetch(new URL(reference.path, "https://api.github.com"), {
      headers: { Accept: "application/vnd.github+json" },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6000),
    });
    if (response.status === 404) {
      await response.body?.cancel();
      throw new ApiFailure(404, "GITHUB_EVIDENCE_NOT_PUBLIC", "GitHub не нашёл публичный материал по ссылке.");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error();
    }
    evidence = await readJsonBody(response.body, 256 * 1024);
    if (reference.kind === "pull") {
      const pull = pullSchema.parse(evidence);
      return {
        kind: reference.kind,
        accountMatches: pull.user !== null && String(pull.user.id) === source.data.github_id,
        accountLogin: pull.user?.login ?? null,
        merged: pull.merged,
      };
    }
    const repository = repositorySchema.parse(evidence);
    return {
      kind: reference.kind,
      accountMatches: String(repository.owner.id) === source.data.github_id,
      accountLogin: repository.owner.login,
      merged: null,
    };
  } catch (error) {
    if (error instanceof ApiFailure && error.code === "GITHUB_EVIDENCE_NOT_PUBLIC") throw error;
    throw new ApiFailure(502, "GITHUB_EVIDENCE_UNAVAILABLE", "Не удалось получить публичные сведения GitHub.");
  }
}
