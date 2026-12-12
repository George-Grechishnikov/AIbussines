import { createPassport } from "@/server/passport";
import { errorResponse, json, parseRequest } from "@/server/http";
import { passportRequestSchema } from "@/server/schemas";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const { input, project } = await parseRequest(request, passportRequestSchema);
    return json(createPassport(input, project));
  } catch (error) { return errorResponse(error); }
}
