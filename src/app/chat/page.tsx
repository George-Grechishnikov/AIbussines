import { VectorChat } from '@/components/vector-chat';
import './chat.css';

export const dynamic = 'force-dynamic';

export default function Home() {
  const provider = process.env.LLM_PROVIDER;
  const name = provider === 'ollama' ? 'Ollama · локально' : provider === 'gigachat' ? 'GigaChat' : 'YandexGPT';
  return <VectorChat provider={name} />;
}
