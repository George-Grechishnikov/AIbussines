import type { z } from 'zod';
import { apiClient, ApiClientError } from '@/shared/api-client';
import type { AnalyzeRequest, ChatRequest, PassportRequest } from '@/shared/contracts';
import { analyzeResponseSchema, chatResponseSchema, passportResponseSchema } from './schemas';

function decode<Output>(data: unknown, schema: z.ZodType<Output>): Output {
  const validated = schema.safeParse(data);
  if (!validated.success) {
    throw new ApiClientError('INVALID_RESPONSE', 'Сервис вернул данные в неожиданном формате.');
  }
  return validated.data;
}

export const requestChat = async (body: ChatRequest, signal: AbortSignal) =>
  decode(await apiClient.chat(body, { signal }), chatResponseSchema);

export const requestAnalysis = async (body: AnalyzeRequest, signal: AbortSignal) =>
  decode(await apiClient.analyze(body, { signal }), analyzeResponseSchema);

export const requestPassport = async (body: PassportRequest, signal: AbortSignal) =>
  decode(await apiClient.passport(body, { signal }), passportResponseSchema);

export function errorMessage(error: unknown) {
  return error instanceof ApiClientError ? error.message : 'Связь с сервисом прервалась. Попробуйте ещё раз.';
}
