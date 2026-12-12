import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";

export const runtime = "nodejs";

const maxBody = 64 * 1024;
const maxAudio = 16 * 1024 * 1024;
let busy = false;

function failure(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function isLocal(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
    && request.headers.get("origin") === url.protocol + "//" + host;
}

async function parseText(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return failure(400, "INVALID_TEXT");
  try {
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBody) {
        void reader.cancel().catch(() => undefined);
        return failure(413, "TOO_LARGE");
      }
      chunks.push(value);
    }
    const body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    if (typeof body?.text !== "string" || !body.text.trim()) return failure(400, "INVALID_TEXT");
    if (body.text.length > 3000) return failure(413, "TOO_LARGE");
    return body.text.trim().replace(/\s+/g, " ") as string;
  } catch {
    return failure(400, "INVALID_TEXT");
  } finally {
    reader.releaseLock();
  }
}

// Piper выдаёт монофонический PCM 16 bit. Частота зависит от выбранного голоса.
function wavResponse(pcm: Buffer, sampleRate: number) {
  const audio = new Uint8Array(44 + pcm.length);
  const header = Buffer.from(audio.buffer, 0, 44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  audio.set(pcm, 44);
  return new Response(audio, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
}

function synthesize(bin: string, model: string, text: string, rate: number, signal: AbortSignal) {
  return new Promise<Response>((resolve) => {
    const child = spawn(bin, ["-m", model, "--output-raw"], { stdio: ["pipe", "pipe", "ignore"] });
    const chunks: Buffer[] = [];
    let size = 0;
    let stopped: Response | undefined;
    function stop(response: Response) {
      if (stopped) return;
      stopped = response;
      child.kill("SIGKILL");
    }
    const abort = () => stop(failure(499, "ABORTED"));
    const timer = setTimeout(() => stop(failure(504, "TIMEOUT")), 25_000);
    signal.addEventListener("abort", abort, { once: true });
    function finish(response: Response) {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      resolve(stopped ?? response);
    }
    child.once("error", () => finish(failure(503, "UNAVAILABLE")));
    child.stdin.on("error", () => stop(failure(500, "SYNTHESIS_FAILED")));
    child.stdout.on("error", () => stop(failure(500, "SYNTHESIS_FAILED")));
    child.stdout.on("data", (chunk: Buffer) => {
      if (stopped) return;
      size += chunk.length;
      if (size > maxAudio) return stop(failure(500, "SYNTHESIS_FAILED"));
      chunks.push(chunk);
    });
    child.once("close", code => {
      if (stopped) return finish(stopped);
      if (code !== 0 || !size || size % 2) return finish(failure(500, "SYNTHESIS_FAILED"));
      finish(wavResponse(Buffer.concat(chunks, size), rate));
    });
    child.stdin.end(text + "\n");
  });
}

export async function POST(request: Request) {
  if (!isLocal(request)) return failure(403, "FORBIDDEN");
  if (request.signal.aborted) return failure(499, "ABORTED");
  if (Number(request.headers.get("content-length")) > maxBody) return failure(413, "TOO_LARGE");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return failure(400, "INVALID_TEXT");
  }
  const text = await parseText(request);
  if (request.signal.aborted) return failure(499, "ABORTED");
  if (typeof text !== "string") return text;
  const { PIPER_BIN: bin, PIPER_MODEL: model } = process.env;
  if (!bin || !model) return failure(503, "UNAVAILABLE");
  if (busy) return failure(429, "BUSY");
  busy = true;
  try {
    await access(model);
    const rate = JSON.parse(await readFile(model + ".json", "utf8")).audio.sample_rate;
    if (!Number.isInteger(rate) || rate < 8000 || rate > 96000) return failure(503, "UNAVAILABLE");
    if (request.signal.aborted) return failure(499, "ABORTED");
    return await synthesize(bin, model, text, rate, request.signal);
  } catch {
    return failure(503, "UNAVAILABLE");
  } finally {
    busy = false;
  }
}
