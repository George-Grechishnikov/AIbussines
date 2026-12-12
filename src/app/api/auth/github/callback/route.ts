import type { NextRequest } from "next/server";
import { errorResponse } from "@/server/http";
import { appOrigin, clearGithubFlow, finishGithubLogin } from "@/server/marketplace/auth";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  try { return await finishGithubLogin(request); }
  catch (error) {
    const response = errorResponse(error);
    response.headers.set("Referrer-Policy", "no-referrer");
    try { appOrigin(); clearGithubFlow(response); } catch { /* No cookie scope without the app origin. */ }
    return response;
  }
}
