import type { NextRequest } from "next/server";
import { z } from "zod";
import { parseRequest } from "@/server/http";
import { changeProfileStatus, getProfile, saveProfile } from "@/server/marketplace/profiles";
import { marketplaceRoute } from "@/server/marketplace/route";
import { profileActionSchema, profileSchema } from "@/server/marketplace/schemas";

export const runtime = "nodejs";
const saveSchema = z.strictObject({ details: profileSchema, revision: z.int().positive().nullable() });
export function GET(request: NextRequest) {
  return marketplaceRoute(request, async actor => ({ profile: await getProfile(actor.id) }));
}
export function PUT(request: NextRequest) {
  return marketplaceRoute(request, async actor => {
    const { details, revision } = await parseRequest(request, saveSchema);
    return { profile: await saveProfile(actor.id, details, revision) };
  });
}
export function POST(request: NextRequest) {
  return marketplaceRoute(request, async actor => {
    const { action, revision } = await parseRequest(request, profileActionSchema);
    return { profile: await changeProfileStatus(actor.id, action, revision) };
  });
}
