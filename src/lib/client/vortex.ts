import { Camera, DoubleSide, Mesh, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer } from 'three';

// Сетка описывает шесть складок одной поверхности. Координата u идёт
// поперёк складок, v проходит по спирали от тыльной стороны вглубь центра.
const folds = 6;
const subdivisions = 36;
const period = 10_000;

const vertexShader = /* glsl */ `
  uniform float phase;
  uniform float folds;
  uniform float subdivisions;
  varying vec3 surfaceNormal;
  varying vec4 detail;
  varying float depth;
  varying float column;
  const float tau = 6.28318530718;

  mat2 rotate2d(float angle) {
    return mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  }

  vec3 surface(float u, float arc, out vec4 local) {
    float p = fract(u);
    // За один цикл складки смещаются ровно на два шага.
    float turn = (u * tau - 2.0 * phase) / folds;
    float a = turn + 5.55 * (arc / tau - 0.25)
            + 0.13 * sin(arc - 1.0) + 0.12 * sin(2.0 * arc - phase);
    float angle = a + 0.15 * sin(2.0 * a - 0.48 * cos(phase) + 0.4 * arc)
                    + 0.083 * sin(3.0 * a - 0.9 * arc + phase);

    float side = cos(arc);
    float inner = max(0.0, -side);
    float lip = sin(p * 0.34 * tau);
    float ridge = 0.088 * (lip * lip - 0.5) * (0.6 + 0.38 * side);
    float wave = 0.027 * cos(3.0 * angle + 0.8 * arc + phase)
               + 0.025 * sin(2.0 * angle - 1.3 * arc - phase);

    // У горловины радиус быстро уменьшается, а глубина растёт.
    float radius = 0.61 + side * (0.39 + ridge) - 0.208 * pow(inner, 5.0)
                 + wave * (0.37 + 0.34 * side);
    float z = (0.419 + ridge) * sin(arc) - 0.085 * (1.0 - side) * (1.0 - side)
            - 0.52 * pow(inner, 4.0) + wave * 0.60
            + 0.022 * cos(2.0 * angle - 0.5 * sin(phase)) * (0.7 + 0.3 * side);
    local = vec4(p, radius, arc, angle);
    vec3 point = vec3(radius * cos(angle), radius * sin(angle), z);
    point.yz = rotate2d(0.40 + 0.05 * cos(phase)) * point.yz;
    point.xy = rotate2d(0.44) * point.xy;
    point.xy /= 1.0 - 0.085 * point.z;
    return point;
  }

  void main() {
    // Последняя узкая полоса каждого витка соединяет гребень с основанием следующего.
    column = round(uv.x * folds * subdivisions);
    float u = floor(column / subdivisions)
            + 0.999 * mod(column, subdivisions) / (subdivisions - 1.0);
    float arc = tau * (0.70 * uv.y - 0.20);
    vec3 point = surface(u, arc, detail);
    vec4 unused;
    vec3 across = surface(u + 0.0005, arc, unused) - point;
    vec3 along = surface(u, arc + 0.001, unused) - point;
    surfaceNormal = normalize(cross(across, along));
    depth = point.z;
    gl_Position = vec4(0.844 * point.xy - vec2(0.0, 0.02), -0.6 * point.z, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float subdivisions;
  uniform float phase;
  varying vec3 surfaceNormal;
  varying vec4 detail;
  varying float depth;
  varying float column;

  float strip(float distanceToLight, float width) {
    float d = distanceToLight / width;
    return exp(-d * d);
  }

  float clamp01(float value) { return clamp(value, 0.0, 1.0); }

  // Отражения широкого верхнего источника, узкой боковой полосы и контрового света.
  float studio(vec3 n, float key) {
    float fill = dot(n.xy, vec2(0.39, -0.915));
    float top = strip(key - 0.1, 0.14) * clamp01(0.2 + n.y * 0.8 - n.x * 0.65);
    float side = 0.9 * strip(fill - 0.35, 0.075) * clamp01(n.x * n.y + 0.6)
               + 0.7 * strip(key + 0.77, 0.052);
    float rim = 0.7 * strip(n.z, 0.13) + 0.59 * strip(fill + 0.5, 0.16) * clamp01(n.y * 2.0)
              + 0.6 * strip(fill + 0.53, 0.038);
    return 0.9 * (top + side) + rim;
  }

  void main() {
    vec3 n = normalize(surfaceNormal);
    // На боковой грани профиль переходит от 1 обратно к 0.
    // Не повторяем весь узор на этом узком стыке.
    bool seam = mod(column, subdivisions) >= subdivisions - 1.0;
    float p = seam ? 0.045 : clamp01(detail.x);
    float radius = detail.y;
    float key = dot(n.xy, vec2(0.72, 0.69));
    float ambient = clamp01(0.59 + depth * 0.61 + n.y * 0.27);
    float exposure = (0.075 + 0.925 * clamp01((radius - 0.08) / 0.58))
                   * (0.22 + 0.78 * clamp01(p * 2.5));
    float cobalt = (0.42 + 0.54 * ambient + 0.29 * sin(key * 8.0 + 0.1)) * exposure;

    // Бегущий вдоль рёбер блик. Вдали тонкие линии сливаются без мерцания.
    float pulse = 0.55 + 0.45 * sin(3.0 * detail.z - 2.0 * phase - detail.w);
    float grooves = 12.0 * p;
    float threads = pow(max(0.0, cos(grooves * 6.2831853)), 2.0);
    threads = mix(threads, 0.25, smoothstep(0.15, 0.55, fwidth(grooves)));
    if (seam) threads = 0.0;
    float edge = strip(p - 0.968, 0.014) + 0.36 * strip(p - 0.895, 0.013);
    float glint = (0.33 * threads + 1.2 * edge) * (0.65 + 0.46 * pulse) * (0.55 + 0.5 * ambient);
    float shine = exposure * (0.9 * studio(n, key) + glint
                + 0.18 * strip(p - 0.86, 0.076) + 0.12 * strip(p - 0.3, 0.18));
    float reflection = clamp01(exposure * 1.7) * (0.3 + 0.7 * pulse)
                     * (0.22 * strip(p - 0.22, 0.06) + 0.3 * strip(p - 0.23, 0.016)
                     + 0.34 * strip(p - 0.96, 0.1) + 0.57 * strip(p - 0.844, 0.008));

    vec3 blue = vec3(2.0 + 18.0 * cobalt, 7.0 + 55.0 * pow(cobalt, 1.85), 38.0 + 220.0 * cobalt);
    blue.g += 48.0 * strip(p - 0.7, 0.17) * exposure;
    vec3 ice = vec3(192.0 * pow(shine, 2.15), 180.0 * pow(shine, 1.24), 158.0 * shine);
    gl_FragColor = vec4((blue + ice + reflection * vec3(118, 210, 185)) / 255.0, 1.0);
  }
`;

export function mountVortex(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const camera = new Camera();
  const surface = new PlaneGeometry(1, 1, folds * subdivisions, 128);
  const phase = { value: 0 };
  const finish = new ShaderMaterial({
    vertexShader, fragmentShader, side: DoubleSide,
    uniforms: { phase, folds: { value: folds }, subdivisions: { value: subdivisions } },
  });
  const vortex = new Mesh(surface, finish);
  vortex.frustumCulled = false;
  scene.add(vortex);

  // Целое отношение сторон буфера и элемента сглаживает тонкие рёбра.
  function resize() {
    const size = Math.round(canvas.getBoundingClientRect().width * 2);
    if (size > 0) renderer.setSize(size, size, false);
  }
  resize();
  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(canvas);
  renderer.render(scene, camera);

  let frame = 0;
  let lastFrame = 0;
  let elapsed = 0;
  function render(now: number) {
    frame = requestAnimationFrame(render);
    const delta = now - lastFrame;
    if (delta < 15) return;
    if (lastFrame) elapsed = (elapsed + Math.min(delta, 50)) % period;
    lastFrame = now;
    phase.value = elapsed / period * Math.PI * 2;
    renderer.render(scene, camera);
  }

  const observer = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    lastFrame = 0;
    if (entry.isIntersecting) frame = requestAnimationFrame(render);
  });
  observer.observe(canvas);
  return () => {
    observer.disconnect();
    sizeObserver.disconnect();
    cancelAnimationFrame(frame);
    surface.dispose();
    finish.dispose();
    renderer.dispose();
  };
}
