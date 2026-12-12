import "server-only";
import type { NextRequest } from "next/server";
import { ApiFailure, errorResponse, json } from "@/server/http";
import { requireActor } from "./auth";

type Actor = Awaited<ReturnType<typeof requireActor>>;
export async function marketplaceRoute<T>(
  request: NextRequest,
  action: (actor: Actor) => T | Promise<T>,
  options: { status?: number; moderator?: boolean } = {},
) {
  try {
    const actor = await requireActor(request);
    if (options.moderator && !actor.moderator) {
      throw new ApiFailure(403, "MODERATOR_REQUIRED", "Доступно только модератору.");
    }
    return json(await action(actor), options.status);
  } catch (error) { return errorResponse(error); }
}
