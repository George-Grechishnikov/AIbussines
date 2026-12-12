import {
  DataTexture, DoubleSide, LinearFilter, Mesh, OrthographicCamera, Scene,
  ShaderMaterial, WebGLRenderer, type BufferGeometry,
} from 'three';
import { sculpture, studio } from './sculpture';

function material() {
  const size = 256;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + .5) * 2 / size - 1;
    const y = (Math.floor(i / size) + .5) * 2 / size - 1;
    pixels.set(studio(x, y, Math.sqrt(Math.max(0, 1 - x*x - y*y))), i * 4);
    pixels[i * 4 + 3] = 255;
  }
  const enamel = new DataTexture(new Uint8Array(pixels.buffer), size, size);
  enamel.minFilter = enamel.magFilter = LinearFilter;
  enamel.needsUpdate = true;
  const finish = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { enamel: { value: enamel } },
    vertexShader: `
      uniform sampler2D enamel;
      attribute float exposure;
      varying vec3 paint;
      void main() {
        vec3 n = normalize(normalMatrix * normal);
        paint = texture2D(enamel, n.xy * .5 + .5).rgb * exposure;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 paint;
      void main() { gl_FragColor = vec4(paint, 1.); }
    `,
  });
  return { finish, enamel };
}

export function mountKinetic(canvas: HTMLCanvasElement, context: WebGL2RenderingContext, index: number, paused: boolean) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const camera = new OrthographicCamera(-1.06, 1.06, 1.06, -1.06, .01, 10);
  camera.position.z = 4;
  const { finish, enamel } = material();
  const objects = new Map<number, BufferGeometry>();
  function load(form: number) {
    if (!objects.has(form)) objects.set(form, sculpture(form));
    return objects.get(form)!;
  }
  const shape = new Mesh(load(index), finish);
  scene.add(shape);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let visible = true, playing = !paused, time = 0, last = 0, frame = 0;
  let active = index, target = index, phase = 1;
  let pitch = 0, yaw = 0, desiredPitch = 0, desiredYaw = 0;
  let drag: { id: number; x: number; y: number } | null = null;
  let dirty = true;

  function schedule() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(render);
  }
  function render(now: number) {
    frame = 0;
    const dt = Math.min((now - last) / 1000, .05);
    const auto = playing && !drag;
    const moving = Math.abs(pitch-desiredPitch) + Math.abs(yaw-desiredYaw) > .0005;
    if (!dirty && !moving && !auto && phase >= 1) return;
    if (!dirty && auto && !moving && phase >= 1 && dt < .028) return schedule();
    last = now;
    if (auto) time += dt;
    const amount = reduce.matches ? 1 : 1 - Math.exp(-dt * 16);
    pitch += (desiredPitch-pitch) * amount;
    yaw += (desiredYaw-yaw) * amount;
    if (phase < 1) phase = reduce.matches ? 1 : Math.min(1, phase + dt * 1.65);
    if (phase >= .5 && active !== target) {
      shape.geometry = load(target);
      active = target;
      pitch = desiredPitch = yaw = desiredYaw = time = 0;
    }
    const turn = Math.sin(phase*Math.PI) ** 4;
    shape.scale.setScalar(1 - turn);
    shape.rotation.set(
      pitch + .23*Math.sin(time * .62),
      yaw + .27*Math.sin(time * .52) + turn * 1.7,
      .16*time + .07*Math.sin(time * .83) + turn * .6,
    );
    renderer.render(scene, camera);
    dirty = false;
    if (auto || moving || phase < 1) schedule();
  }
  function resize() {
    const size = Math.min(1500, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)));
    if (!size) return;
    renderer.setSize(size, size, false);
    dirty = true;
    schedule();
  }
  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY };
  }
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    const factor = 4 / Math.max(canvas.clientWidth, 1);
    desiredYaw += factor * (e.clientX - drag.x);
    desiredPitch += factor * (e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
    schedule();
  }
  function release(e: PointerEvent) {
    if (e.pointerId === drag?.id) { drag = null; schedule(); }
  }
  function key(e: KeyboardEvent) {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Home') time = desiredYaw = desiredPitch = 0;
    if (e.key === 'ArrowLeft') desiredYaw -= .34;
    if (e.key === 'ArrowRight') desiredYaw += .34;
    if (e.key === 'ArrowDown') desiredPitch += .34;
    if (e.key === 'ArrowUp') desiredPitch -= .34;
    dirty = true;
    schedule();
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
    else { cancelAnimationFrame(frame); frame = 0; }
  });
  const sizing = new ResizeObserver(resize);
  observer.observe(canvas);
  sizing.observe(canvas);
  document.addEventListener('visibilitychange', schedule);
  canvas.addEventListener('pointerdown',down);
  canvas.addEventListener('pointermove',move);
  canvas.addEventListener('lostpointercapture',release);
  canvas.addEventListener('keydown',key);
  resize();
  cancelAnimationFrame(frame);
  render(performance.now());
  return {
    select(next: number) {
      if (target === next) return;
      target = next;
      phase = 0;
      schedule();
    },
    pause(still: boolean) {
      playing = !still;
      if (playing) schedule();
    },
    dispose() {
      cancelAnimationFrame(frame);
      sizing.disconnect();
      observer.disconnect();
      document.removeEventListener('visibilitychange',schedule);
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('lostpointercapture',release);
      canvas.removeEventListener('keydown',key);
      objects.forEach(geo => geo.dispose());
      enamel.dispose();
      finish.dispose();
      renderer.dispose();
    },
  };
}
