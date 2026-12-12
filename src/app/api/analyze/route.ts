import { runAnalysis } from "@/server/analysis";
import { errorResponse, json, parseRequest } from "@/server/http";
import { analyzeRequestSchema } from "@/server/schemas";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const { input } = await parseRequest(request, analyzeRequestSchema);
    return json({ result: runAnalysis(input) });
  } catch (error) { return errorResponse(error); }
}
