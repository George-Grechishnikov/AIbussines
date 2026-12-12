import { execFile } from "node:child_process";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export const runtime = "nodejs";

const run = promisify(execFile);
const sampleRate = 16_000;
const maxBytes = 44 + 40 * sampleRate * 2;
let busy = false;

function failure(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function isLocal(request: Request) {
  const url = new URL(request.url);
  // Next может подставить localhost вместо адреса 127.0.0.1 в request.url.
  const host = request.headers.get("host") ?? url.host;
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
    && request.headers.get("origin") === url.protocol + "//" + host;
}

// Клиент отправляет только WAV с фиксированным заголовком без метаданных.
function validWav(wav: Buffer) {
  return wav.length > 44 && wav.length % 2 === 0
    && wav.toString("latin1", 0, 4) === "RIFF"
    && wav.readUInt32LE(4) === wav.length - 8
    && wav.toString("latin1", 8, 16) === "WAVEfmt "
    && wav.readUInt32LE(16) === 16
    && wav.readUInt16LE(20) === 1
    && wav.readUInt16LE(22) === 1
    && wav.readUInt32LE(24) === sampleRate
    && wav.readUInt32LE(28) === sampleRate * 2
    && wav.readUInt16LE(32) === 2
    && wav.readUInt16LE(34) === 16
    && wav.toString("latin1", 36, 40) === "data"
    && wav.readUInt32LE(40) === wav.length - 44;
}

async function readAudio(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  if (!isLocal(request)) return failure(403, "FORBIDDEN");
  if (request.signal.aborted) return failure(499, "ABORTED");
  if (Number(request.headers.get("content-length")) > maxBytes) return failure(413, "TOO_LARGE");
  if (!request.body || request.headers.get("content-type")?.split(";")[0] !== "audio/wav") {
    return failure(400, "INVALID_AUDIO");
  }
  const model = process.env.WHISPER_MODEL;
  if (!model) return failure(503, "UNAVAILABLE");

  const wav = await readAudio(request.body).catch(() => Buffer.alloc(0));
  if (request.signal.aborted) return failure(499, "ABORTED");
  if (!wav) return failure(413, "TOO_LARGE");
  if (!validWav(wav)) return failure(400, "INVALID_AUDIO");
  if (wav.subarray(44).every(byte => byte === 0)) return failure(422, "NO_SPEECH");
  if (busy) return failure(429, "BUSY");

  busy = true;
  let directory: string | undefined;
  try {
    await access(model);
    directory = await mkdtemp(join(tmpdir(), "rosa-speech-"));
    const file = join(directory, "input.wav");
    await writeFile(file, wav, { mode: 0o600 });
    const { stdout } = await run("whisper-cli", ["-m", model, "-l", "ru", "-np", "-nt", "-f", file], {
      signal: request.signal, timeout: 25_000, maxBuffer: 64 * 1024, encoding: "utf8",
    });
    const text = stdout.trim().replace(/\s+/g, " ");
    if (!text || /^\[.*\]$/.test(text)) return failure(422, "NO_SPEECH");
    return Response.json({ text }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (request.signal.aborted) return failure(499, "ABORTED");
    const { code, killed } = error as NodeJS.ErrnoException & { killed?: boolean };
    if (code === "ENOENT" || code === "EACCES") return failure(503, "UNAVAILABLE");
    if (killed || code === "ETIMEDOUT") return failure(504, "TIMEOUT");
    return failure(500, "RECOGNITION_FAILED");
  } finally {
    busy = false;
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}
