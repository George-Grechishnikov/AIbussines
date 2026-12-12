import type { NextRequest } from "next/server";
import { parseRequest } from "@/server/http";
import { moderate, moderationQueue } from "@/server/marketplace/profiles";
import { marketplaceRoute } from "@/server/marketplace/route";
import { reviewSchema } from "@/server/marketplace/schemas";

export const runtime = "nodejs";
export function GET(request: NextRequest) {
  return marketplaceRoute(request, moderationQueue, { moderator: true });
}
export function POST(request: NextRequest) {
  return marketplaceRoute(request, async actor => moderate(actor.id, await parseRequest(request, reviewSchema)), { moderator: true });
}
