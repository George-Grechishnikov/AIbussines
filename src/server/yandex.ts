import "server-only";
import { z } from "zod";
import type { ChatRequest } from "@/shared/contracts";
import { readJsonBody } from "./http";
import { llmResponseSchema } from "./schemas";
import { diagnosticPrompt } from "./prompt";

const configSchema = z.object({
  YANDEX_API_KEY: z.string().trim().min(1),
  YANDEX_FOLDER_ID: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  YANDEX_MODEL: z.string().regex(/^[a-zA-Z0-9_./-]{1,100}$/).default("yandexgpt-5.1"),
  YANDEX_RESPONSE_FORMAT: z.enum(["json_schema", "json_object"]).default("json_schema"),
  LLM_MODE: z.enum(["auto", "guided"]).default("auto"),
});
const envelopeSchema = z.object({ choices: z.array(z.object({
  finish_reason: z.literal("stop"), message: z.object({ content: z.string().min(1).max(16000) }),
})).min(1) });
const outputJsonSchema = z.toJSONSchema(llmResponseSchema, { io: "output" });

export async function yandexCompletion(request: ChatRequest, signal?: AbortSignal) {
  if (signal?.aborted) return null;
  const config = configSchema.safeParse(process.env);
  if (!config.success || config.data.LLM_MODE === "guided") return null;
  const env = config.data;
  // One bounded request per turn. Unsupported schema or any failure falls back to the questionnaire.
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch("https://ai.api.cloud.yandex.net/v1/chat/completions", {
      method: "POST", cache: "no-store", signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Api-Key ${env.YANDEX_API_KEY}`, "OpenAI-Project": env.YANDEX_FOLDER_ID },
      body: JSON.stringify({
        model: `gpt://${env.YANDEX_FOLDER_ID}/${env.YANDEX_MODEL}`,
        temperature: 0.2, max_tokens: 700, stream: false,
        response_format: env.YANDEX_RESPONSE_FORMAT === "json_schema"
          ? { type: "json_schema", json_schema: { name: "business_diagnostic", schema: outputJsonSchema } }
          : { type: "json_object" },
        messages: [
          { role: "system", content: diagnosticPrompt(request) },
          { role: "user", content: JSON.stringify({ kind: "current_draft_data", draft: request.draft, projectDraft: request.projectDraft }) },
          ...request.messages.slice(-12),
        ],
      }),
    });
    if (!response.ok) { await response.body?.cancel(); return null; }
    const envelope = envelopeSchema.parse(await readJsonBody(response.body));
    return llmResponseSchema.parse(JSON.parse(envelope.choices[0].message.content));
  } catch { return null; }
  finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}
