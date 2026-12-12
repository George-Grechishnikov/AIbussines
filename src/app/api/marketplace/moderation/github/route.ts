import type { NextRequest } from "next/server";
import { z } from "zod";
import { parseRequest } from "@/server/http";
import { inspectGithubEvidence } from "@/server/marketplace/github-evidence";
import { marketplaceRoute } from "@/server/marketplace/route";
import { uuidSchema } from "@/server/marketplace/schemas";

export const runtime = "nodejs";
const evidenceQuery = z.strictObject({ caseId: uuidSchema, linkIndex: z.int().min(0).max(4) });
export function POST(request: NextRequest) {
  return marketplaceRoute(request, async actor => {
    const { caseId, linkIndex } = await parseRequest(request, evidenceQuery);
    return inspectGithubEvidence(actor.id, caseId, linkIndex);
  }, { moderator: true });
}
