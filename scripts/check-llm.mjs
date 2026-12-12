import assert from "node:assert/strict";
import { EMPTY_DRAFT } from "../src/shared/contracts.ts";

if (process.argv.includes("--help")) {
  console.log("Start the local server with the selected provider configured, then run npm run check:llm.");
  console.log("Optional: LLM_CHECK_BASE_URL=http://127.0.0.1:3130 npm run check:llm");
  console.log("Makes one diagnostic request. Requires a real provider response: guided is not a pass.");
  process.exit(0);
}

async function main() {
  // Fail before touching the network if this terminal is not configured for a live test.
  const provider = process.env.LLM_PROVIDER ?? "yandex";
  if (provider === "gigachat") {
    if (!process.env.GIGACHAT_AUTH_KEY?.trim()) {
      throw new Error("NOT VERIFIED: set GIGACHAT_AUTH_KEY in .env.local and restart the server.");
    }
  } else if (provider === "ollama") {
    // Local Ollama needs no cloud credentials.
  } else if (provider !== "yandex") {
    throw new Error("NOT VERIFIED: set LLM_PROVIDER to ollama, gigachat or yandex.");
  } else if (!process.env.YANDEX_API_KEY?.trim() || !process.env.YANDEX_FOLDER_ID?.trim()) {
    throw new Error("NOT VERIFIED: set YANDEX_API_KEY and YANDEX_FOLDER_ID in .env.local, then restart the local server.");
  }
  if (process.env.LLM_MODE === "guided") throw new Error("NOT VERIFIED: set LLM_MODE=auto and restart the local server.");
  const base = new URL(process.env.LLM_CHECK_BASE_URL || "http://127.0.0.1:3000");
  if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || !['http:', 'https:'].includes(base.protocol)) {
    throw new Error("This check accepts a local server address only.");
  }
  assert.equal(base.username, "", "Do not put credentials in the test URL.");
  assert.equal(base.password, "", "Do not put credentials in the test URL.");

  const response = await fetch(new URL("/api/chat", base), {
    method: "POST", headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(provider === "ollama" && process.env.NEXT_PUBLIC_OLLAMA_CPU === "1" ? 130_000 : 15_000),
    body: JSON.stringify({
      messages: [{ role: "user", content: "Процесс: обработка входящих заявок. Объём — 1000 заявок в месяц. Время, стоимость часа и бюджет пока неизвестны. Условия готовности пока не уточнял." }],
      draft: structuredClone(EMPTY_DRAFT),
    }),
  });
  if (!response.ok) throw new Error(`NOT VERIFIED: local /api/chat returned HTTP ${response.status}.`);
  let data;
  try { data = await response.json(); }
  catch { throw new Error("NOT VERIFIED: local server returned invalid JSON."); }
  if (data.mode !== "llm") {
    throw new Error("NOT VERIFIED: response is guided. Check the local server env, model access and provider availability; fallback alone does not identify the cause.");
  }
  assert.equal(typeof data.reply, "string", "Missing assistant reply.");
  assert.ok(data.reply.length > 0, "Empty assistant reply.");
  assert.equal(data.draft?.monthlyVolume, 1000, "Explicit monthly volume was not extracted.");
  assert.ok(typeof data.draft?.process === "string" && data.draft.process.length > 0, "Process was not extracted.");
  for (const key of ["minutesPerItem", "hourlyCost", "budget"]) {
    assert.equal(data.draft[key], null, `Unknown field ${key} must remain null.`);
    assert.ok(data.missing.includes(key), `Missing field ${key} must be listed.`);
  }
  assert.deepEqual(data.draft.readiness, EMPTY_DRAFT.readiness, "Unknown readiness must remain null.");
  console.log("PASS: live LLM mode, explicit volume extracted, unknown figures/readiness preserved.");
  console.log("This verifies one diagnostic case; it is not full product acceptance.");
}

main().catch(error => {
  // Do not print the response, draft, env, provider body or exception stack.
  const message = error instanceof assert.AssertionError ? error.message.split("\n")[0]
    : error instanceof Error && /^(NOT VERIFIED|This check|Do not put)/.test(error.message)
      ? error.message : "NOT VERIFIED: local server request failed or timed out.";
  console.error(message);
  process.exitCode = 1;
});
