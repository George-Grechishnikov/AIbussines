'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Rotate3D } from 'lucide-react';
import type { mountKinetic } from '@/lib/client/kinetic';

export function DecisionArt({ index }: { index: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const control = useRef<ReturnType<typeof mountKinetic> | null>(null);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);
  const current = useRef(index);

  useEffect(() => {
    current.current = index;
    control.current?.select(index);
  }, [index]);

  useEffect(() => {
    const element = canvas.current!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let done = false;
    function preference() {
      setPaused(reduce.matches);
      control.current?.pause(reduce.matches);
    }
    function stop() {
      control.current?.dispose();
      control.current = null;
      setLive(false);
    }
    async function init() {
      const context = element.getContext('webgl2', { alpha:true, antialias:true });
      if (!context) return;
      const { mountKinetic } = await import('@/lib/client/kinetic');
      if (done || context.isContextLost()) return;
      control.current = mountKinetic(element, context, current.current, reduce.matches);
      preference();
      setLive(true);
    }
    init().catch(stop);
    reduce.addEventListener('change',preference);
    element.addEventListener('webglcontextlost',stop);
    return () => {
      done = true;
      reduce.removeEventListener('change',preference);
      element.removeEventListener('webglcontextlost',stop);
      control.current?.dispose();
      control.current = null;
    };
  }, []);
  return (
    <div className="kinetic" data-live={live}>
      <div className="kinetic-stage">
        {!live && <div className="kinetic-print" key={index} style={{backgroundImage:`url(/rosa-${index}.webp)`}} />}
        <canvas ref={canvas} tabIndex={live ? 0 : -1} aria-hidden={!live} role="img"
          aria-label="Объёмная форма. Поверните её перетаскиванием или клавишами со стрелками. Home возвращает начальный ракурс." />
      </div>
      {live && <div className="kinetic-tools">
        <Rotate3D size={18} strokeWidth={1.6} aria-hidden="true" />
        <span>Потяните, чтобы вращать</span>
        <button type="button" aria-label={paused ? 'Запустить вращение' : 'Остановить вращение'}
          onClick={() => { control.current?.pause(!paused); setPaused(!paused); }}>
          {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
        </button>
      </div>}
    </div>
  );
}
