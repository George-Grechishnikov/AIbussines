'use client';

import { useEffect, useRef, useState } from 'react';

// Native page scroll owns the timeline. Both the pin duration and the
// positions of the manual controls are measured from the actual layout.
export function useScrollSteps(count: number) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const layout = useRef({ length: 0, top: 0 });

  useEffect(() => {
    const reel = track.current!;
    const scene = reel.firstElementChild as HTMLElement;
    let frame = 0;
    let last = -1;

    function sync() {
      frame = 0;
      const { length, top } = layout.current;
      if (!length) return;
      const position = (top - reel.getBoundingClientRect().top) / length;
      const progress = Math.max(0, Math.min(1, position));
      if (last === progress) return;
      last = progress;
      scene.style.setProperty('--travel', String(progress));
      setIndex(Math.round(progress * (count - 1)));
    }
    function measure() {
      const top = Math.round(Math.min(0, (window.innerHeight - scene.offsetHeight) / 2));
      scene.style.top = top + 'px';
      layout.current = { length: reel.offsetHeight - scene.offsetHeight, top };
      last = -1;
      schedule();
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(sync);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(reel);
    observer.observe(scene);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(frame);
    };
  }, [count]);

  function select(step: number) {
    const reel = track.current;
    const { length, top } = layout.current;
    setIndex(step);
    if (!reel || !length) return;
    const start = scrollY + reel.getBoundingClientRect().top - top;
    window.scrollTo({ top: start + length * step / (count - 1), behavior:'instant' });
  }
  return { track, index, select };
}
