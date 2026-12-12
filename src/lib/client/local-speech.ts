const rate = 16000;

const errors: Record<string, string> = {
  'not-allowed': 'Браузер запретил микрофон. Проверьте разрешения сайта.',
  'no-speech': 'Речь не слышна. Проверьте выбранный микрофон.',
  'audio-capture': 'Браузер не смог открыть микрофон.',
  network: 'Браузер не смог подключиться к сервису распознавания.',
  NotAllowedError: 'Доступ к микрофону запрещён. Разрешите его для сайта и приложения в настройках macOS или откройте чат в Chrome.',
  NotFoundError: 'Микрофон не найден. Выберите устройство ввода в настройках звука.',
  NotReadableError: 'Микрофон занят или отключён. Проверьте устройство ввода.',
  NO_SPEECH: 'Речь не слышна. Проверьте выбранный микрофон и повторите фразу.',
  BUSY: 'Распознавание занято. Повторите через несколько секунд.',
  UNAVAILABLE: 'На этом компьютере не настроена модель Whisper.',
  TIMEOUT: 'Распознавание заняло слишком много времени. Повторите короткой фразой.',
  FORBIDDEN: 'Локальное распознавание доступно только на этом компьютере.',
  UNSUPPORTED: 'Этот браузер не даёт доступ к записи. Откройте чат в Chrome.',
  NETWORK: 'Нет связи с локальным сервером распознавания.',
};

export function speechError(code: string) {
  return errors[code] ?? 'Не удалось распознать запись. Повторите фразу или продолжайте текстом.';
}

function wav(samples: Int16Array) {
  const bytes = new ArrayBuffer(44 + samples.byteLength);
  const view = new DataView(bytes);
  const label = (offset: number, text: string) => new Uint8Array(bytes).set(new TextEncoder().encode(text), offset);
  label(0, 'RIFF');
  view.setUint32(4, bytes.byteLength - 8, true);
  label(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, 'data');
  view.setUint32(40, samples.byteLength, true);
  new Int16Array(bytes, 44).set(samples);
  return bytes;
}

export class LocalSpeech {
  lang = 'ru-RU';
  onresult!: (event: { results: { transcript: string }[][] }) => void;
  onerror!: (event: { error: string }) => void;
  onend!: () => void;
  onspeechstart?: () => void;
  onprocessing?: () => void;
  onlevel?: (level: number, seconds: number) => void;
  pauseSeconds = 1;
  private finish?: () => void;

  stop() {
    this.finish?.();
  }

  private controller = new AbortController();
  private context?: AudioContext;
  private stream?: MediaStream;
  private timer?: number;

  private release() {
    this.finish = undefined;
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach(track => track.stop());
    if (this.context) void this.context.close();
    this.context = undefined;
  }

  abort() {
    this.controller.abort();
    this.release();
  }

  private fail(error: string) {
    if (this.controller.signal.aborted) return;
    this.abort();
    this.onerror({ error });
    this.onend();
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) return this.fail('UNSUPPORTED');
    try {
      const context = this.context = new AudioContext({ sampleRate: rate });
      const resume = context.resume();
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: {
        noiseSuppression: true, echoCancellation: true, autoGainControl: true,
      } });
      if (this.controller.signal.aborted) return this.release();
      await Promise.all([resume, context.audioWorklet.addModule('/rosa-mic.js')]);
      if (this.controller.signal.aborted) return;
      const source = context.createMediaStreamSource(this.stream);
      const node = new AudioWorkletNode(context, 'rosa-mic');
      const samples = new Int16Array(40 * rate);
      let count = 0;
      let lastSound = 0;
      let started = false;
      this.finish = () => {
        if (!started) return this.fail('NO_SPEECH');
        this.release();
        this.onprocessing?.();
        void this.transcribe(samples.subarray(0, count));
      };
      this.stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (this.context) this.fail('NotReadableError');
      });
      let lastUpdate = -rate;
      this.timer = window.setTimeout(() => this.finish?.(), 42000);
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (!this.context) return;
        let energy = 0;
        for (const value of data) {
          energy += value * value;
          if (count < samples.length) samples[count++] = Math.round(Math.max(-1, Math.min(1, value)) * 32767);
        }
        const rms = Math.sqrt(energy / data.length);
        if (count - lastUpdate > rate / 12) {
          this.onlevel?.(Math.min(1, rms * 10), Math.floor(count / rate));
          lastUpdate = count;
        }
        if (rms > 0.012) {
          lastSound = count;
          if (!started) this.onspeechstart?.();
          started = true;
        }
        if (!started && count >= 15 * rate) return this.fail('NO_SPEECH');
        if (started && (count - lastSound > rate * this.pauseSeconds || count >= samples.length)) this.finish?.();
      };
      source.connect(node).connect(context.destination);
    } catch (error) {
      this.fail(error instanceof Error ? error.name : 'UNSUPPORTED');
    }
  }

  private async transcribe(samples: Int16Array) {
    const signal = this.controller.signal;
    this.timer = window.setTimeout(() => this.fail('TIMEOUT'), 30000);
    try {
      const response = await fetch('/api/speech', {
        method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav(samples), signal,
      });
      const result = await response.json();
      if (signal.aborted) return;
      if (!response.ok || !result.text) return this.fail(result.error || 'NO_SPEECH');
      clearTimeout(this.timer);
      this.onresult({ results: [[{ transcript: result.text }]] });
      this.onend();
    } catch { this.fail('NETWORK'); }
  }
}
