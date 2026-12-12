import type { NextRequest } from "next/server";
import { errorResponse } from "@/server/http";
import { beginGithubLogin } from "@/server/marketplace/auth";

export const runtime = "nodejs";
export function GET(request: NextRequest) {
  try { return beginGithubLogin(request); }
  catch (error) { return errorResponse(error); }
}
