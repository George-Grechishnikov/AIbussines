import assert from "node:assert/strict";
import { EMPTY_DRAFT, DEMO_INPUT } from "../src/shared/contracts.ts";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3000";
async function post(path, body) {
  const response = await fetch(new URL(path, base), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, data: await response.json() };
}
const chat = await post("/api/chat", { messages: [], draft: EMPTY_DRAFT });
assert.equal(chat.status, 200);
assert.equal(chat.data.mode, "guided");
assert.deepEqual(chat.data.draft, EMPTY_DRAFT);
assert.equal(chat.data.missing[0], "process");
console.log("PASS: offline chat and contract");

const invalid = await post("/api/analyze", { input: { ...DEMO_INPUT, monthlyVolume: -1 } });
assert.equal(invalid.status, 400);
assert.equal(invalid.data.error.code, "INVALID_REQUEST");
console.log("PASS: invalid analysis rejected");

for (const path of ["/api/analyze", "/api/passport"]) {
  const response = await post(path, { input: DEMO_INPUT });
  assert.ok([200, 503].includes(response.status), `Unexpected status ${response.status}`);
  if (response.status === 503) {
    assert.equal(response.data.error.code, "CORE_UNAVAILABLE");
    console.log(`PASS: ${path} explicitly reports absent Core (503)`);
  } else {
    assert.ok(path === "/api/analyze" ? response.data.result : "passport" in response.data);
    console.log(`PASS: ${path} returned integrated Core response (economic acceptance still required)`);
  }
}
const home = await fetch(base);
assert.equal(home.status, 200);
console.log("PASS: HTTP homepage");
