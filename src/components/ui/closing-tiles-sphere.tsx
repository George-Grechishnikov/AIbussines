"use client";

/*
 * Closing scene, ported from floo.design: a field of work tiles on the inside of a slowly
 * turning sphere, with a "Let's build yours" call to action.
 * Based on the Marquee portfolio by Andrii Boichuk.
 * © 2026 Andrii Boichuk · https://aboichuk.com · Code: MIT License, keep this notice
 * (https://aboichuk.com/privacy/#license) · ref ab-fbf82ebd
 */

import { useEffect, useEffectEvent, useRef, useState } from "react";
import styles from "./closing-tiles-sphere.module.css";

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const clamp = (a: number, v: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp(0, (v - a) / (b - a), 1);
  return t * t * (3 - 2 * t);
};

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Layout = { F: number; w: number; h: number; W: number; H: number; safe: Rect; lat: number[]; lon: number[]; img: number[] };

// On phones the form occupies the full width. Centre the first visible
// latitude in the space between the controls and the form on each side.
function portraitLayout(W: number, H: number, safe: Rect, nImg: number): Layout {
  const F = H * 0.8;
  const gap = H / 2 - safe.y1;
  const h = Math.min(87, W * 0.18, gap * 0.37);
  const w = h * 4 / 3;
  const columns = Math.max(4, Math.floor(TAU * F / (w * 1.55)));
  const lat: number[] = [];
  const lon: number[] = [];
  const img: number[] = [];
  for (const sign of [-1, 1]) {
    for (let row = 0; row < 2; row++) {
      const y = safe.y1 + gap * (row ? 0.96 : 0.39);
      for (let column = 0; column < columns; column++) {
        lat.push(sign * Math.atan(y / F));
        lon.push((column + row * 0.5 + sign * 0.18) * TAU / columns);
        img.push((column + row * 7 + (sign > 0 ? 12 : 0)) % nImg);
      }
    }
  }
  return { F, w, h, W, H, safe, lat, lon, img };
}

// Same grid as the original: a chessboard of cells on a sphere around the camera.
function layout(W: number, H: number, safe: Rect, rows: number, fov: number, fill: number, nImg: number): Layout {
  if (W < 620 && W < H) return portraitLayout(W, H, safe, nImg);
  const F = Math.max(W, H * 1.2, 560) / 2 / Math.tan(clamp(25, fov, 65) * RAD);
  const span = 2 * Math.atan(Math.sqrt(W * H) / 2 / F);
  const l = clamp(0.7, Math.sqrt(W * H) / 1138, 1);
  const d = (span / clamp(2, rows * l, 16)) * 1.06;
  const c = clamp(0.4, fill, 0.9);
  const u = (safe.y1 - safe.y0) / 2;
  const p = Math.max(8, H / 2 - u);
  const big = F * d * c > 0.75 * p;
  const m = big ? Math.max(d, Math.atan((u + p / 2) / F)) : d;
  const h = big ? Math.min(0.6 * p, F * m * c) : F * m * c;
  const w = (h * 4) / 3;
  const I = Math.min(
    Math.floor((72 * RAD) / m),
    Math.max(1, Math.ceil((Math.atan((H / 2 + Math.abs(safe.y0 + safe.y1) / 2) / F) + h / F / 2) / m - 1e-9) - 1),
  );
  const B = Math.cos(Math.min(I * m + h / F / 2, Math.PI / 2 - 0.01));
  const D = 2 * Math.max(1, Math.floor((Math.PI * B) / ((m * 4) / 3)));
  const j = TAU / D;
  const lat: number[] = [];
  const lon: number[] = [];
  const img: number[] = [];
  for (let V = -I; V <= I; V++)
    for (let L = V & 1; L < D; L += 2) {
      lat.push(V * m);
      lon.push(L * j);
      img.push((((L >> 1) + (V + I) * 5) % nImg + nImg) % nImg);
    }
  return { F, w, h, W, H, safe, lat, lon, img };
}

// Projected look of one tile: visible or not, and how washed out (near the copy, at the edges).
function wash(o: Layout, lat: number, lon: number) {
  const { F, w, h, W, H, safe } = o;
  const cl = Math.cos(lat);
  const sl = Math.sin(lat);
  const co = Math.cos(lon);
  const so = Math.sin(lon);
  const ctr = [F * cl * so, F * sl, F * cl * co];
  const ex = [co, 0, -so];
  const ey = [-sl * so, cl, -sl * co];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
    const z = ctr[2] + (a * w * ex[2] + b * h * ey[2]) / 2;
    if (z < 0.15 * F) return 1;
    xs.push((F * (ctr[0] + (a * w * ex[0] + b * h * ey[0]) / 2)) / z);
    ys.push((-F * (ctr[1] + (a * w * ex[1] + b * h * ey[1]) / 2)) / z);
  }
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  if (x0 > W / 2 || x1 < -W / 2 || y0 > H / 2 || y1 < -H / 2) return 1;
  const A = cl * co;
  const mx = (F * cl * so) / A;
  const my = (-F * sl) / A;
  const k = 1.08;
  const bx0 = mx + (x0 - mx) * k;
  const bx1 = mx + (x1 - mx) * k;
  const by0 = my + (y0 - my) * k;
  const by1 = my + (y1 - my) * k;
  const ft = Math.max(
    smooth(0, 1.5 * w, Math.max(safe.x0 - 2 - bx1, bx0 - safe.x1 - 2)),
    smooth(0, 0.15 * h, Math.max(safe.y0 - 2 - by1, by0 - safe.y1 - 2)),
  );
  const X = 0.34 * smooth(0.7, 1.3, Math.hypot(mx / (W / 2), my / (H / 2)));
  const facing = cl * co - (w * Math.abs(so) + h * Math.abs(sl * co)) / 2 / F;
  return 1 - (1 - X) * ft * smooth(0.15, 0.32, facing);
}

type ClosingTilesProps = {
  onScatter: () => void;
  scattered: boolean;
  paused?: boolean;
};

export function ClosingTiles({ onScatter, scattered, paused = false }: ClosingTilesProps) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const tileEls = useRef<(HTMLDivElement | null)[]>([]);
  const angle = useRef(0);
  const scatter = useEffectEvent(onScatter);
  const [grid, setGrid] = useState<Layout | null>(null);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    const copy = field.parentElement?.querySelector<HTMLElement>("[data-sphere-safe]");
    const observer = new ResizeObserver(() => {
      const { width, height } = field.getBoundingClientRect();
      if (!width || !height) return;
      const halfWidth = Math.min(width, copy?.offsetWidth || 440) / 2 + 12;
      const halfHeight = Math.min(height * 0.65, copy?.offsetHeight || 260) / 2 + 12;
      const safe = { x0: -halfWidth, y0: -halfHeight, x1: halfWidth, y1: halfHeight };
      setGrid(layout(width, height, safe, 9, 47, 0.9, 24));
    });
    observer.observe(field);
    if (copy) observer.observe(copy);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field || !grid) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let down: { x: number; y: number; id: number; moved: boolean } | null = null;
    let velocity = 0;
    let frameId = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const elapsed = clamp(0, (now - last) / 1000, 0.04);
      last = now;
      if (!down && !paused && !reduced.matches && !scattered) {
        velocity *= Math.exp(-elapsed * 3);
        angle.current = (angle.current + elapsed * (4 * RAD * 1.3 + velocity)) % TAU;
      }
      for (let i = 0; i < grid.lat.length; i++) {
        const tile = tileEls.current[i];
        if (!tile) continue;
        const lon = (grid.lon[i] + angle.current + TAU + Math.PI) % TAU - Math.PI;
        const lat = grid.lat[i];
        const opacity = Math.abs(lon) > 1.45 ? 0 : 1 - wash(grid, lat, lon);
        if (opacity < 0.005) {
          if (tile.style.visibility !== "hidden") tile.style.visibility = "hidden";
          continue;
        }
        tile.style.visibility = "visible";
        tile.style.opacity = opacity.toFixed(3);
        tile.style.pointerEvents = opacity > 0.4 && !scattered ? "auto" : "none";
        tile.style.transform = `translateZ(${grid.F}px) rotateY(${-lon}rad) rotateX(${-lat}rad) translateZ(${-grid.F}px)`;
        if (scattered) {
          // Follow the projected ray from the centre, independently of sphere rotation.
          const direction = Math.atan2(-Math.tan(lat), Math.sin(lon));
          const distance = Math.hypot(grid.W, grid.H) * (0.62 + (i % 7) * 0.025);
          tile.style.setProperty("--dx", `${distance * Math.cos(direction)}px`);
          tile.style.setProperty("--dy", `${distance * Math.sin(direction)}px`);
          tile.style.setProperty("--spin", `${(i % 2 ? 1 : -1) * (15 + i % 27)}deg`);
        }
      }
      if (!paused && !reduced.matches && !scattered) frameId = requestAnimationFrame(draw);
    };

    const redraw = () => {
      cancelAnimationFrame(frameId);
      draw(performance.now());
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary || scattered) return;
      down = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
      velocity = 0;
    };
    const onMove = (event: PointerEvent) => {
      if (!down || down.id !== event.pointerId) return;
      const dx = event.clientX - down.x;
      if (!down.moved && Math.hypot(dx, event.clientY - down.y) < 5) return;
      down.moved = true;
      down.x = event.clientX;
      angle.current = (angle.current + dx / grid.F) % TAU;
      velocity = clamp(-1.5, dx / grid.F * 30, 1.5);
      if (paused || reduced.matches) redraw();
    };
    const onUp = (event: PointerEvent) => {
      if (!down || down.id !== event.pointerId) return;
      const tap = !down.moved && event.type === "pointerup";
      down = null;
      if (tap && event.target instanceof Element && field.contains(event.target.closest("[data-tile]"))) {
        scatter();
      }
    };
    redraw();
    reduced.addEventListener("change", redraw);
    field.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      cancelAnimationFrame(frameId);
      reduced.removeEventListener("change", redraw);
      field.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [grid, scattered, paused]);

  return (
    <div ref={fieldRef} aria-hidden="true" className={styles.field}
      data-scattered={scattered} style={{ perspective: grid?.F }}>
      <div className={styles.origin}>
        {grid?.img.map((image, index) => (
          <div
            key={index}
            ref={(tile) => { tileEls.current[index] = tile; }}
            className={styles.tile}
            data-tile={index}
            style={{
              width: grid.w, height: grid.h, left: -grid.w / 2, top: -grid.h / 2,
              backgroundImage: `url(/auth-posters/${String(image + 1).padStart(2, "0")}.webp)`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
