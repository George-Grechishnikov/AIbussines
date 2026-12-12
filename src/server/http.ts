import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ApiError } from "@/shared/contracts";

export class ApiFailure extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const MAX_BODY_BYTES = 64 * 1024;

// Bound the stream itself: Content-Length may be missing or forged.
export async function readJsonBody(body: ReadableStream<Uint8Array> | null, limit = MAX_BODY_BYTES): Promise<unknown> {
  if (!body) throw new ApiFailure(400, "INVALID_JSON", "Ожидается JSON-тело запроса.");
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => undefined);
        throw new ApiFailure(413, "BODY_TOO_LARGE", "Слишком большой запрос.");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    if (error instanceof ApiFailure) throw error;
    throw new ApiFailure(400, "INVALID_JSON", "Некорректный JSON.");
  } finally { reader.releaseLock(); }
}

export async function parseRequest<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiFailure(415, "UNSUPPORTED_MEDIA_TYPE", "Используйте Content-Type: application/json.");
  }
  const length = Number(request.headers.get("content-length"));
  if (length > MAX_BODY_BYTES) throw new ApiFailure(413, "BODY_TOO_LARGE", "Слишком большой запрос.");
  const parsed = schema.safeParse(await readJsonBody(request.body));
  if (!parsed.success) throw new ApiFailure(400, "INVALID_REQUEST", "Проверьте поля и допустимые диапазоны данных.");
  return parsed.data;
}

export function json<T>(data: T, status = 200, headers?: HeadersInit) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
}
export function errorResponse(error: unknown) {
  if (error instanceof ApiFailure) {
    return json<ApiError>({ error: { code: error.code, message: error.message } }, error.status,
      error.status === 429 ? { "Retry-After": "60" } : undefined);
  }
  // Never echo exception messages, provider responses, conversations or secrets.
  return json<ApiError>({ error: { code: "INTERNAL_ERROR", message: "Не удалось обработать запрос. Повторите позже." } }, 500);
}
