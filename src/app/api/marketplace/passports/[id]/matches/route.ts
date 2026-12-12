import type { NextRequest } from "next/server";
import { ApiFailure } from "@/server/http";
import { findMatches } from "@/server/marketplace/passports";
import { marketplaceRoute } from "@/server/marketplace/route";
import { uuidSchema } from "@/server/marketplace/schemas";

export const runtime = "nodejs";
export function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return marketplaceRoute(request, async actor => {
    const id = uuidSchema.safeParse((await context.params).id);
    if (!id.success) throw new ApiFailure(404, "PASSPORT_NOT_FOUND", "Паспорт не найден.");
    return findMatches(actor.id, id.data);
  });
}
