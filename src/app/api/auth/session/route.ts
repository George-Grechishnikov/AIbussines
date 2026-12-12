import type { NextRequest } from "next/server";
import type { MarketplaceSession } from "@/shared/marketplace";
import { errorResponse, json } from "@/server/http";
import { currentActor, logout } from "@/server/marketplace/auth";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try {
    const actor = await currentActor(request);
    const user = actor && { id: actor.id, hasPassword: actor.hasPassword, githubLogin: actor.githubLogin, moderator: actor.moderator };
    return json<MarketplaceSession>({ user });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: NextRequest) {
  try { return await logout(request); }
  catch (error) { return errorResponse(error); }
}
