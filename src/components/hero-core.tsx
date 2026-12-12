'use client';

import { useState } from 'react';
import { BarChart3, ClipboardList, FileText, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { BrandMark } from './brand';
import { productName } from '@/lib/brand';

const modules = [
  { icon: ClipboardList, title: 'Диагностика', description: 'Фиксируем объём операций, время и стоимость работы.', x: 104, y: 120, path: 'M104 120 Q208 84 279 167' },
  { icon: ShieldCheck, title: 'Готовность', description: 'Проверяем замеры, доступ к данным, возможность интеграции и ответственных.', x: 236, y: 47, path: 'M236 47 Q205 116 279 167' },
  { icon: BarChart3, title: 'Экономика', description: 'Сравниваем текущий процесс, обычную автоматизацию и внедрение ИИ.', x: 429, y: 91, path: 'M429 91 Q331 62 279 167' },
  { icon: SlidersHorizontal, title: 'Симулятор', description: 'Пересчитываем прогноз и рекомендацию, когда вы меняете вводные.', x: 455, y: 223, path: 'M455 223 Q383 266 279 167' },
  { icon: FileText, title: 'Паспорт', description: 'Собираем требования к пилоту и критерии, по которым его стоит оценить.', x: 209, y: 272, path: 'M209 272 Q285 255 279 167' },
];

export function HeroCore() {
  const [current, setCurrent] = useState(0);
  const active = modules[current];

  return (
    <figure className="orbit" aria-label={`Схема расчёта ${productName}`}>
      <div className="orbit-top">
        <span>{productName}</span>
        <span className="orbit-top-note">Схема расчёта</span>
      </div>
      <div className="orbit-map" role="group" aria-label="Этапы расчёта">
        <svg className="orbit-geometry" viewBox="0 0 560 320" aria-hidden="true">
          <g className="orbit-guides">
            <path d="M25 167 H535 M279 17 V302" strokeDasharray="2 7" />
            <ellipse cx="279" cy="167" rx="211" ry="107" transform="rotate(-16 279 167)" />
            <ellipse cx="279" cy="167" rx="230" ry="128" transform="rotate(-16 279 167)" opacity=".55" />
            <circle cx="279" cy="167" r="67" strokeDasharray="2 5" />
            <path d="M33 35v18m-9-9h18m469 210v18m-9-9h18m-469 10v18m-9-9h18" />
          </g>
          <g className="orbit-routes">
            {modules.map(({ title, path }) => <path key={title} d={path} />)}
            <path className="orbit-route-active" d={active.path} />
            <path key={active.title} className="orbit-beam" d={active.path} pathLength="1" />
          </g>
        </svg>
        <div className="orbit-hub" aria-hidden="true"><BrandMark /></div>
        {modules.map(({ icon: Icon, x, y, title }, index) => (
          <button key={title} type="button" className="orbit-node" style={{ left: `${100 * x / 560}%`, top: `${100 * y / 320}%` }}
            onClick={() => setCurrent(index)} aria-label={title} aria-pressed={index === current} aria-controls="orbit-detail">
            <Icon size={20} aria-hidden="true" />
            <span className="orbit-node-label">{title}</span>
          </button>
        ))}
      </div>
      <figcaption className="orbit-caption" id="orbit-detail" aria-live="polite">
        <span className="orbit-count">{String(current + 1).padStart(2, '0')} / {String(modules.length).padStart(2, '0')}</span>
        <div><h2>{active.title}</h2><p>{active.description}</p></div>
      </figcaption>
    </figure>
  );
}
