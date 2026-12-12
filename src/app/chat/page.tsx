import { VectorChat } from '@/components/vector-chat';
import './chat.css';

export const dynamic = 'force-dynamic';

export default function Home() {
  const provider = process.env.LLM_PROVIDER;
  const name = provider === 'ollama' ? 'Ollama · локально' : provider === 'gigachat' ? 'GigaChat' : 'YandexGPT';
  return <VectorChat provider={name} neuralVoice={Boolean(process.env.PIPER_MODEL && process.env.PIPER_BIN)} localSpeech={Boolean(process.env.WHISPER_MODEL)} />;
}
