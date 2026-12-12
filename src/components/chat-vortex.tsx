import { useEffect, useRef, useState } from 'react';

export function ChatVortex() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const element = canvas.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let disposed = false;
    let stop: (() => void) | undefined;

    function pause() {
      stop?.();
      stop = undefined;
      setLive(false);
    }

    async function start() {
      if (reduced.matches) return pause();
      const context = element.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
      if (!context) return;
      const { mountVortex } = await import('@/lib/client/vortex');
      if (disposed || reduced.matches || stop || context.isContextLost()) return;
      stop = mountVortex(element, context);
      setLive(true);
    }

    const refresh = () => { void start().catch(pause); };
    refresh();
    reduced.addEventListener('change', refresh);
    element.addEventListener('webglcontextlost', pause);
    element.addEventListener('webglcontextrestored', refresh);
    return () => {
      disposed = true;
      stop?.();
      reduced.removeEventListener('change', refresh);
      element.removeEventListener('webglcontextlost', pause);
      element.removeEventListener('webglcontextrestored', refresh);
    };
  }, []);

  return (
    <canvas
      className="orbit" ref={canvas} width={480} height={480} aria-hidden="true"
      style={live ? undefined : { background: 'url(/rosa-vortex.webp) center / contain no-repeat' }}
    />
  );
}
