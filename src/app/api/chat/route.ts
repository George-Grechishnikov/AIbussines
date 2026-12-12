import { chat } from "@/server/chat";
import { errorResponse, json, parseRequest } from "@/server/http";
import { limitChat } from "@/server/rate-limit";
import { chatRequestSchema } from "@/server/schemas";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    limitChat(request);
    return json(await chat(await parseRequest(request, chatRequestSchema), request.signal));
  } catch (error) { return errorResponse(error); }
}
