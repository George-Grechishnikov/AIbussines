import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/voice/route";

const spawn = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ spawn }));

vi.mock("node:fs/promises", async importOriginal => ({
  ...await importOriginal<typeof import("node:fs/promises")>(),
  access: vi.fn().mockResolvedValue(undefined),
  readFile: vi.fn().mockResolvedValue(JSON.stringify({ audio: { sample_rate: 22050 } })),
}));

const local = "http://127.0.0.1:39179";
const message = "Сколько операций выполняется за месяц?";

function request(body: unknown = { text: message }, origin = local, host = local) {
  return new Request(host + "/api/voice", {
    method: "POST",
    headers: { "content-type": "application/json", origin, host: new URL(host).host },
    body: JSON.stringify(body),
  });
}

async function expectError(input: Request, status: number, error: string) {
  const response = await POST(input);
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

function fakePiper() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(),
  });
  return child;
}

describe("Локальная озвучка ответов", () => {
  beforeEach(() => {
    vi.stubEnv("PIPER_BIN", "/private/test-piper");
    vi.stubEnv("PIPER_MODEL", "/private/voice.onnx");
    spawn.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("доступна только со страницы локального приложения", async () => {
    const missing = request();
    missing.headers.delete("origin");
    await expectError(missing, 403, "FORBIDDEN");
    await expectError(request(undefined, "http://127.0.0.1:39180"), 403, "FORBIDDEN");
    await expectError(request(undefined, "https://example.org", "https://example.org"), 403, "FORBIDDEN");
    expect(spawn).not.toHaveBeenCalled();
  });

  it.each([null, {}, { text: 124 }, { text: " \n  " }])("проверяет текст перед запуском синтеза — %j", async body => {
    await expectError(request(body), 400, "INVALID_TEXT");
    expect(spawn).not.toHaveBeenCalled();
  });

  it("отклоняет слишком длинную реплику", async () => {
    await expectError(request({ text: "а".repeat(3001) }), 413, "TOO_LARGE");
    expect(spawn).not.toHaveBeenCalled();
  });

  it.each(["PIPER_BIN", "PIPER_MODEL"])("сообщает об отсутствии настройки %s", async name => {
    vi.stubEnv(name, undefined);
    await expectError(request(), 503, "UNAVAILABLE");
    expect(spawn).not.toHaveBeenCalled();
  });

  it("не запускает синтез для отменённого запроса", async () => {
    const input = new Request(request(), { signal: AbortSignal.abort() });
    await expectError(input, 499, "ABORTED");
    expect(spawn).not.toHaveBeenCalled();
  });

  it("оборачивает PCM от Piper в WAV с частотой из настроек голоса", async () => {
    const child = fakePiper();
    const pcm = Buffer.from([0, 0, 42, 0, 127, 0, 0, 0]);
    child.stdin.once("finish", () => {
      child.stdout.end(pcm);
      child.emit("close", 0);
    });
    spawn.mockReturnValueOnce(child);

    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("audio/wav");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(child.stdin.read().toString().trim()).toBe(message);
    const audio = Buffer.from(await response.arrayBuffer());
    expect(audio.toString("ascii", 0, 4)).toBe("RIFF");
    expect(audio.toString("ascii", 8, 12)).toBe("WAVE");
    expect(audio.readUInt32LE(4)).toBe(audio.length - 8);
    expect(audio.readUInt16LE(22)).toBe(1);
    expect(audio.readUInt32LE(24)).toBe(22050);
    expect(audio.readUInt16LE(34)).toBe(16);
    expect(audio.readUInt32LE(40)).toBe(pcm.length);
    expect(audio.subarray(44)).toEqual(pcm);
  });

  it("не отдаёт пользователю содержимое stderr при сбое Piper", async () => {
    const child = fakePiper();
    child.stdin.once("finish", () => {
      child.stderr.end("Cannot load /private/voice.onnx");
      child.emit("close", 1);
    });
    spawn.mockReturnValueOnce(child);
    await expectError(request(), 500, "SYNTHESIS_FAILED");
  });

  it("не считает пустой ответ Piper успешной озвучкой", async () => {
    const child = fakePiper();
    child.stdin.once("finish", () => child.emit("close", 0));
    spawn.mockReturnValueOnce(child);
    await expectError(request(), 500, "SYNTHESIS_FAILED");
  });

  it("прерывает синтез, когда пользователь перебивает голос", async () => {
    const controller = new AbortController();
    const child = fakePiper();
    child.stdin.once("finish", () => controller.abort());
    child.kill.mockImplementation(() => queueMicrotask(() => child.emit("close", null)));
    spawn.mockReturnValueOnce(child);
    await expectError(new Request(request(), { signal: controller.signal }), 499, "ABORTED");
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it("возвращает явную ошибку, если Piper занят, и ограничивает ожидание", async () => {
    vi.useFakeTimers();
    const child = fakePiper();
    const started = Promise.withResolvers<void>();
    child.stdin.once("finish", () => started.resolve());
    child.kill.mockImplementation(() => queueMicrotask(() => child.emit("close", null)));
    spawn.mockReturnValueOnce(child);
    const response = expectError(request(), 504, "TIMEOUT");
    await started.promise;
    await expectError(request(), 429, "BUSY");
    expect(spawn).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(26_000);
    await response;
    expect(child.kill).toHaveBeenCalled();
  });
});
