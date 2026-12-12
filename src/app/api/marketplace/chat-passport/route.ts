import { sameOrigin, user } from "@/server/account";
import { runAnalysis } from "@/server/analysis";
import { ApiFailure, errorResponse, json, parseRequest } from "@/server/http";
import { createPassport } from "@/server/passport";
import { passportRequestSchema } from "@/server/schemas";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) throw new ApiFailure(403, "ORIGIN_FORBIDDEN", "Откройте паспорт с адреса Росы.");
    if (!user(request)) throw new ApiFailure(401, "LOGIN_REQUIRED", "Войдите в кабинет предпринимателя.");
    const { input, project } = await parseRequest(request, passportRequestSchema);
    return json(createPassport(input, project, { result: runAnalysis(input), catalog: "marketplace" }));
  } catch (error) {
    return errorResponse(error);
  }
}
