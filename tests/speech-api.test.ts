import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/speech/route";

const transcribe = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({
  execFile: Object.assign(vi.fn(), { [Symbol.for("nodejs.util.promisify.custom")]: transcribe }),
}));
vi.mock("node:fs/promises", async importOriginal => ({
  ...await importOriginal<typeof import("node:fs/promises")>(),
  access: vi.fn().mockResolvedValue(undefined),
}));

const local = "http://127.0.0.1:39179";

// Стандартный PCM WAV с тестовым тоном. Микрофон и установленная модель не требуются.
function wav(seconds = 1) {
  const sampleRate = 16000;
  const bytes = seconds * sampleRate * 2;
  const audio = Buffer.alloc(44 + bytes);
  audio.write("RIFF", 0);
  audio.writeUInt32LE(36 + bytes, 4);
  audio.write("WAVEfmt ", 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(sampleRate, 24);
  audio.writeUInt32LE(sampleRate * 2, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write("data", 36);
  audio.writeUInt32LE(bytes, 40);
  for (let i = 0; i < bytes / 2; i++) audio.writeInt16LE(5000 * Math.sin(i / 5), 44 + 2 * i);
  return audio;
}

function request(body = wav(), origin = local, host = local) {
  return new Request(host + "/api/speech", {
    method: "POST",
    headers: { "content-type": "audio/wav", origin, host: new URL(host).host },
    body,
  });
}

async function expectError(input: Request, status: number, error: string) {
  const response = await POST(input);
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

describe("Локальный голосовой ввод", () => {
  beforeEach(() => {
    vi.stubEnv("WHISPER_MODEL", "/private/test-model.bin");
    transcribe.mockReset().mockResolvedValue({ stdout: "  Тысяча заявок.\n" });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("распознаёт запись на верхней границе длительности", async () => {
    const response = await POST(request(wav(40)));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: "Тысяча заявок." });
    expect(transcribe).toHaveBeenCalledOnce();
  });

  it("не принимает чужой сайт, другой порт и запрос без Origin", async () => {
    const missing = request();
    missing.headers.delete("origin");
    await expectError(missing, 403, "FORBIDDEN");
    await expectError(request(wav(), "http://127.0.0.1:39180"), 403, "FORBIDDEN");
    await expectError(request(wav(), "https://example.org", "https://example.org"), 403, "FORBIDDEN");
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("отклоняет слишком длинную запись даже без Content-Length", async () => {
    await expectError(request(wav(41)), 413, "TOO_LARGE");
    expect(transcribe).not.toHaveBeenCalled();
  });

  it.each([
    ["формат не PCM", 20, 3],
    ["стерео", 22, 2],
    ["частота 8 кГц", 24, 8000],
    ["8 бит на отсчёт", 34, 8],
    ["некорректная длина данных", 40, 100],
  ] as const)("отклоняет повреждённый WAV — %s", async (_, offset, value) => {
    const audio = wav();
    audio.writeUInt16LE(value, offset);
    await expectError(request(audio), 400, "INVALID_AUDIO");
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("отличает отсутствие модели от нераспознанной речи", async () => {
    vi.stubEnv("WHISPER_MODEL", undefined);
    await expectError(request(), 503, "UNAVAILABLE");
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("не отправляет пустую расшифровку в чат", async () => {
    transcribe.mockResolvedValueOnce({ stdout: " \n" });
    await expectError(request(), 422, "NO_SPEECH");
  });

  it("не раскрывает путь к модели при сбое распознавателя", async () => {
    transcribe.mockRejectedValueOnce(new Error("Cannot load /private/test-model.bin"));
    await expectError(request(), 500, "RECOGNITION_FAILED");
  });

  it("пропускает абсолютную тишину без запуска Whisper", async () => {
    const audio = wav();
    audio.fill(0, 44);
    await expectError(request(audio), 422, "NO_SPEECH");
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("сообщает о таймауте и освобождает очередь для следующей реплики", async () => {
    transcribe.mockRejectedValueOnce({ killed: true });
    await expectError(request(), 504, "TIMEOUT");
    expect((await POST(request())).status).toBe(200);
  });

  it("не запускает второе распознавание одновременно с первым", async () => {
    const started = Promise.withResolvers<void>();
    const result = Promise.withResolvers<{ stdout: string }>();
    transcribe.mockImplementationOnce(() => {
      started.resolve();
      return result.promise;
    });
    const first = POST(request());
    await started.promise;
    try {
      await expectError(request(), 429, "BUSY");
      expect(transcribe).toHaveBeenCalledOnce();
    } finally {
      result.resolve({ stdout: "Ответ" });
      await first;
    }
  });

  it("не обрабатывает отменённый запрос", async () => {
    const input = new Request(request(), { signal: AbortSignal.abort() });
    await expectError(input, 499, "ABORTED");
    expect(transcribe).not.toHaveBeenCalled();
  });
});
