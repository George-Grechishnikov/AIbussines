import type { NextRequest } from "next/server";
import { z } from "zod";
import { parseRequest } from "@/server/http";
import { addCase, changeCaseStatus, editCase, listCases } from "@/server/marketplace/profiles";
import { marketplaceRoute } from "@/server/marketplace/route";
import { caseActionSchema, caseEditSchema, caseSchema } from "@/server/marketplace/schemas";

export const runtime = "nodejs";
const stateChange = caseActionSchema.extend({ action: z.enum(["submit", "withdraw"]) });
export function GET(request: NextRequest) {
  return marketplaceRoute(request, async actor => ({ cases: await listCases(actor.id) }));
}
export function POST(request: NextRequest) {
  return marketplaceRoute(request, async actor => ({ case: await addCase(actor.id, await parseRequest(request, caseSchema)) }), { status: 201 });
}
export function PUT(request: NextRequest) {
  return marketplaceRoute(request, async actor => {
    const { id, revision, details } = await parseRequest(request, caseEditSchema);
    return { case: await editCase(actor.id, id, revision, details) };
  });
}
export function PATCH(request: NextRequest) {
  return marketplaceRoute(request, async actor => {
    const { id, revision, action } = await parseRequest(request, stateChange);
    return { case: await changeCaseStatus(actor.id, id, revision, action) };
  });
}
