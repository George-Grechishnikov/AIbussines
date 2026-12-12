import type { NextRequest } from "next/server";
import { parseRequest } from "@/server/http";
import { publishPassport } from "@/server/marketplace/passports";
import { marketplaceRoute } from "@/server/marketplace/route";
import { marketplacePassportSchema } from "@/server/marketplace/schemas";

export const runtime = "nodejs";
export function POST(request: NextRequest) {
  return marketplaceRoute(request, async actor => publishPassport(actor.id, await parseRequest(request, marketplacePassportSchema)), { status: 201 });
}
