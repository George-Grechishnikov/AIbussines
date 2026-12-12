import { LocalSpeech, speechError } from '@/lib/client/local-speech';
import { useEffect, useEffectEvent, useState } from 'react';

export type Speech = {
  lang: string;
  start(): void;
  abort(): void;
  stop(): void;
  pauseSeconds?: number;
  onlevel?: (level: number, seconds: number) => void;
  onstart?: () => void;
  onresult(event: { results: { transcript: string }[][] }): void;
  onerror(event: { error: string }): void;
  onprocessing?: () => void;
  onend(): void;
  onspeechstart?: () => void;
};

export function recognizer(local: boolean): (new () => Speech) | undefined {
  if (local) return LocalSpeech;
  const browser = window as Window & { webkitSpeechRecognition?: new () => Speech; SpeechRecognition?: new () => Speech };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

type Phase = 'error' | 'processing' | 'off' | 'listening' | 'hearing' | 'speaking' | 'waiting';

export function useConversation(send: (text: string) => void, notice: (message: string) => void, pending: boolean, local: boolean, neural: boolean) {
  const [phase, setPhase] = useState<Phase>('off');
  const [turn, setTurn] = useState(0);
  const [handsFree, setHandsFree] = useState(false);
  const [answer, setAnswer] = useState('');
  const active = phase !== 'off';
  const listening = phase === 'listening' || phase === 'hearing' || phase === 'processing';
  const speaking = phase === 'speaking';
  const monitor = listening || (speaking && handsFree);
  const submit = useEffectEvent(send);

  function stop() {
    setPhase('off');
    setAnswer('');
  }

  function start() {
    if (!recognizer(local) || (!neural && (!window.speechSynthesis || !window.SpeechSynthesisUtterance))) {
      return notice('Браузер не поддерживает голосовой диалог. Продолжайте текстом.');
    }
    notice('');
    setPhase('listening');
  }

  function reply(text: string) {
    if (!active || phase === 'error') return;
    setAnswer(text);
    setPhase(current => current === 'off' ? current : 'speaking');
  }

  useEffect(() => {
    if (pending) return;
    let closed = false;
    function fail(message: string) {
      if (closed) return;
      closed = true;
      setPhase('error');
      notice(message);
    }

    if (monitor) {
      const Recognition = recognizer(local)!;
      const mic = new Recognition();
      mic.lang = 'ru-RU';
      mic.onspeechstart = () => { if (!closed) setPhase('hearing'); };
      mic.onresult = event => {
        if (closed) return;
        const phrase = event.results[0][0].transcript.trim();
        if (!phrase || phrase.length > 4000) return fail('Повторите более короткой фразой.');
        closed = true;
        setTurn(value => value + 1);
        setPhase('waiting');
        submit(phrase);
      };
      mic.onprocessing = () => { if (!closed) setPhase('processing'); };
      mic.onerror = event => fail(speechError(event.error));
      mic.onend = () => fail('Микрофон отключён. Чтобы продолжить, включите разговор снова.');
      try { mic.start(); } catch { fail('Не удалось включить микрофон.'); }
      return () => { closed = true; mic.abort(); };
    }

  }, [monitor, pending, notice, turn, local]);

  useEffect(() => {
    if (pending) return;
    let closed = false;
    if (speaking && neural) {
      const controller = new AbortController();
      const audio = new Audio();
      let url = '';
      function failed() {
        if (closed) return;
        setPhase('error');
        notice('Не удалось воспроизвести локальный голос. Ответ остался в чате.');
      }
      audio.onended = () => { if (!closed) setPhase('listening'); };
      audio.onerror = failed;
      async function play() {
        const response = await fetch('/api/voice', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ text: answer.replace(/₽/g, ' рублей').replace(/ИИ/g, 'искусственный интеллект') }),
        });
        if (!response.ok) return failed();
        const data = await response.blob();
        if (closed) return;
        url = URL.createObjectURL(data);
        audio.src = url;
        await audio.play();
      }
      void play().catch(failed);
      return () => {
        closed = true;
        controller.abort();
        audio.pause();
        if (url) URL.revokeObjectURL(url);
      };
    }
    if (speaking) {
      const voice = new SpeechSynthesisUtterance(answer);
      voice.lang = 'ru-RU';
      voice.onend = () => { if (!closed) setPhase('listening'); };
      voice.onerror = () => {
        if (closed) return;
        setPhase('off');
        notice('Озвучка недоступна. Ответ сохранён в чате.');
      };
      window.speechSynthesis.speak(voice);
      return () => { closed = true; window.speechSynthesis.cancel(); };
    }
  }, [speaking, answer, pending, notice, neural]);

  return { active, phase, handsFree, setHandsFree, start, stop, reply, interrupt: () => setPhase('listening') };
}
