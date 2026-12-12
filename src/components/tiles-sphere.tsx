'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

const latitudeBands = [-1.12, -0.78, -0.41, 0, 0.41, 0.78, 1.12];
const tiles = latitudeBands.flatMap((latitude, row) => {
  const count = Math.round(13 * Math.cos(latitude));
  return Array.from({ length: count }, (_, column) => ({
    latitude,
    longitude: (column + (row % 2) * 0.46) * 2 * Math.PI / count,
    design: (row * 3 + column) % 7,
  }));
});

const tileColors = [
  ['#eaeadd', '#344837'],
  ['#27382f', '#d2ea83'],
  ['#c5d397', '#2f473c'],
  ['#e7e0cb', '#596745'],
  ['#2d4d40', '#cfddbd'],
  ['#bfd3c4', '#38605a'],
  ['#d6dbb0', '#49552b'],
];

function drawTile(ctx: CanvasRenderingContext2D, design: number) {
  const [background, ink] = tileColors[design];
  ctx.fillStyle = background;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(-46, -30, 92, 60, 5);
  ctx.fill();
  ctx.globalAlpha *= 0.8;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.fillRect(-34, -18, 19 + design * 3, 3);
  ctx.globalAlpha *= 0.6;
  ctx.fillRect(-34, -11, 36, 1.5);
  ctx.fillRect(-34, -5, 68, 0.6);

  if (design % 3 === 0) {
    for (let column = 0; column < 6; column++) {
      const height = 5 + ((column + 2) * (column + 1) + design) % 17;
      ctx.fillRect(-30 + column * 11, 20 - height, 7, height);
    }
  } else if (design % 3 === 1) {
    ctx.beginPath();
    ctx.moveTo(-33, 17); ctx.lineTo(-23, 12); ctx.lineTo(-12, 14); ctx.lineTo(1, 5);
    ctx.lineTo(11, 9); ctx.lineTo(23, 1); ctx.lineTo(34, 3);
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    ctx.fillRect(-32, 0, 20, 3); ctx.fillRect(-32, 7, 26, 3); ctx.fillRect(-32, 14, 14, 3);
    ctx.beginPath();
    ctx.arc(20, 10, 11, -Math.PI * 0.5, Math.PI * 1.12);
    ctx.lineWidth = 3.2;
    ctx.stroke();
  }
}

export function TilesSphere() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const angles = useRef({ yaw: -0.37, pitch: -0.1 });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const view = { width: 0, height: 0, scale: 1 };
    let frame = 0;
    let last = 0;
    let visible = false;
    let dragging: { id: number; x: number; y: number } | null = null;

    function draw() {
      if (!ctx) return;
      const { width, height, scale } = view;
      const radius = Math.min(width * 0.41, height * 0.53);
      if (radius <= 0) return;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const { yaw, pitch } = angles.current;
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);

      const projected = tiles.map(({ latitude, longitude, design }) => {
        const theta = longitude + yaw;
        const sl = Math.sin(latitude);
        const cl = Math.cos(latitude);
        const st = Math.sin(theta);
        const ct = Math.cos(theta);
        return {
          x: cl * st, y: sl * cp - cl * ct * sp, z: sl * sp + cl * ct * cp,
          ux: ct, uy: st * sp, vx: -sl * st, vy: cl * cp + sl * ct * sp, design,
        };
      }).sort((a, b) => a.z - b.z);

      for (const tile of projected) {
        const perspective = 1 / (1 - 0.26 * tile.z);
        const zoom = Math.min(1.48, radius / 290) * perspective;
        const alpha = tile.z > 0 ? 0.52 + tile.z * 0.4 : 0.13 + (tile.z + 1) * 0.15;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(width * 0.5 + tile.x * radius * perspective, height * 0.5 + tile.y * radius * perspective);
        const facing = tile.z >= 0 ? 1 : -1;
        ctx.transform(tile.ux * zoom * facing, tile.uy * zoom * facing, tile.vx * zoom, tile.vy * zoom, 0, 0);
        drawTile(ctx, tile.design);
        ctx.restore();
      }
    }

    function tick(time: number) {
      frame = 0;
      if (last && !dragging) angles.current.yaw += Math.min(time - last, 32) * 0.00022;
      last = time;
      draw();
      if (visible && !paused && !motion.matches) frame = requestAnimationFrame(tick);
    }

    function updatePlayback() {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      if (visible && !paused && !motion.matches) frame = requestAnimationFrame(tick);
      else draw();
    }

    const size = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const scale = Math.min(window.devicePixelRatio || 1, 1.75);
      Object.assign(view, { width, height, scale });
      element.width = Math.round(width * scale);
      element.height = Math.round(height * scale);
      draw();
    });

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updatePlayback();
    });

    function down(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return;
      dragging = { id: event.pointerId, x: event.clientX, y: event.clientY };
      element?.setPointerCapture(event.pointerId);
    }

    function move(event: PointerEvent) {
      if (!dragging || dragging.id !== event.pointerId) return;
      angles.current.yaw += (event.clientX - dragging.x) * 0.007;
      const pitch = angles.current.pitch + (event.clientY - dragging.y) * 0.003;
      angles.current.pitch = Math.max(-0.49, Math.min(0.49, pitch));
      dragging = { id: event.pointerId, x: event.clientX, y: event.clientY };
      if (!frame) draw();
    }

    function end(event: PointerEvent) {
      if (dragging?.id === event.pointerId) dragging = null;
    }

    size.observe(element);
    intersection.observe(element);
    motion.addEventListener('change', updatePlayback);
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('lostpointercapture', end);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      intersection.disconnect();
      motion.removeEventListener('change', updatePlayback);
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('lostpointercapture', end);
    };
  }, [paused]);

  return (
    <>
      <canvas className="tiles-sphere" ref={canvas} aria-hidden="true" />
      <button className="sphere-pause" type="button" onClick={() => setPaused(!paused)}
        aria-label={paused ? 'Возобновить вращение' : 'Приостановить вращение'}>
        {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
      </button>
    </>
  );
}
