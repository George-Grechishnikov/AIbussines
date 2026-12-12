import { sameOrigin, user } from "@/server/account";
import { ApiFailure, errorResponse, json, parseRequest } from "@/server/http";
import { matchChatProject } from "@/server/marketplace/passports";
import { marketplacePassportSchema } from "@/server/marketplace/schemas";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) throw new ApiFailure(403, "ORIGIN_FORBIDDEN", "Откройте подбор с адреса Росы.");
    if (!user(request)) throw new ApiFailure(401, "LOGIN_REQUIRED", "Войдите в кабинет предпринимателя.");
    return json(await matchChatProject(await parseRequest(request, marketplacePassportSchema)));
  } catch (error) {
    return errorResponse(error);
  }
}
