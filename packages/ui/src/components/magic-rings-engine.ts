/**
 * MagicRings: glowing rings that ripple out from the centre and react to the pointer.
 * Ported from React Bits (https://reactbits.dev, MIT) as approved on the Klik Go redesign canvas,
 * as a framework-free WebGL2 engine. It never writes style attributes (CSP-safe): it only sizes the
 * <canvas> through its width/height attributes. Under prefers-reduced-motion it draws one still
 * frame (no motion, no bursts). Without WebGL2 it does nothing and the page shows its plain ground.
 */

/** How the rings move. */
export type MagicRingsMotion = "pulse" | "ripple" | "breathe";

export interface MagicRingsOptions {
  /** "light" blends the rings over a light page; "dark" adds glowing light on a dark page. */
  readonly theme?: "light" | "dark";
  /** Inner ring colour (#rrggbb); the rings blend from this to `colorTwo`. */
  readonly color?: string;
  readonly colorTwo?: string;
  readonly ringCount?: number;
  readonly motion?: MagicRingsMotion;
  readonly speed?: number;
  readonly lineThickness?: number;
  readonly glow?: number;
  readonly baseRadius?: number;
  readonly radiusStep?: number;
  readonly expansion?: number;
  readonly taper?: number;
  readonly rotation?: number;
  readonly spin?: number;
  readonly tilt?: number;
  readonly dispersion?: number;
  readonly grain?: number;
  readonly opacity?: number;
  readonly followMouse?: boolean;
  readonly mouseInfluence?: number;
  readonly hoverScale?: number;
  readonly hoverIntensity?: number;
  readonly parallax?: number;
  readonly clickBurst?: boolean;
  readonly intro?: boolean;
  readonly maxDevicePixelRatio?: number;
  /** Force reduced motion (tests); by default the media query decides. */
  readonly reducedMotion?: boolean;
}

/** Stops the animation, removes every listener and releases the WebGL context. */
export type StopMagicRings = () => void;

type Vec3 = [number, number, number];
type Mat3 = [number, number, number, number, number, number, number, number, number];

interface Settings {
  color: Vec3;
  colorTwo: Vec3;
  ringCount: number;
  motion: MagicRingsMotion;
  speed: number;
  lineThickness: number;
  glow: number;
  baseRadius: number;
  radiusStep: number;
  expansion: number;
  taper: number;
  rotation: number;
  spin: number;
  tilt: number;
  dispersion: number;
  grain: number;
  opacity: number;
  followMouse: boolean;
  mouseInfluence: number;
  hoverScale: number;
  hoverIntensity: number;
  parallax: number;
  clickBurst: boolean;
  intro: boolean;
  light: boolean;
  maxRatio: number;
}

interface LinkJob {
  readonly program: WebGLProgram;
  readonly vertex: WebGLShader;
  readonly fragment: WebGLShader;
}

interface Program {
  readonly program: WebGLProgram;
  readonly uniforms: Record<string, WebGLUniformLocation | null>;
}

interface Variant {
  jobs: (LinkJob | null)[];
  programs: (Program | null)[];
  pending: boolean;
}

interface RingState {
  readonly radius: number;
  readonly life: number;
  readonly virtual: number;
  readonly mix: number;
  readonly opening: number;
}

const MAX_RINGS = 12;
const MAX_BURSTS = 3;
const SLOTS = MAX_RINGS + MAX_BURSTS;
const SEGMENTS = 128;
const MOTIONS: readonly MagicRingsMotion[] = ["pulse", "ripple", "breathe"];
const CYCLE = 3.45;
const STAGGER = 0.5;
const DEPTH = 2.6;
const BURST_LIFE = 1.1;
const BURST_SPEED = 0.9;

/* Shaders: verbatim from React Bits MagicRings. */
const FULLSCREEN = `
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;

const STRIP = `
layout(location = 0) in vec2 aSegment;
uniform mat3 uForward;
uniform vec2 uResolution;
uniform float uUnit;
uniform vec2 uCenter;
uniform vec4 uShape[SLOTS];
uniform vec4 uFrame[SLOTS];
uniform float uReach;
uniform float uSplit;
flat out int vSlot;
out vec2 vPlane;
void main() {
  vec4 shape = uShape[gl_InstanceID];
  vec2 origin = uCenter + uFrame[gl_InstanceID].xy;
  float angle = aSegment.x * 6.2831853;
  vec2 direction = vec2(cos(angle), sin(angle));
  vec3 inner = uForward * vec3(origin + direction * shape.x, 1.0);
  vec3 outer = uForward * vec3(origin + direction * (shape.x + 0.01), 1.0);
  float pixels = length(outer.xy / outer.z - inner.xy / inner.z) * 100.0 * uUnit;
  float band = uReach / max(pixels, 1e-3) + uSplit * shape.x;
  vec2 plane = origin + direction * max(shape.x + aSegment.y * band, 0.0);
  vec3 screen = uForward * vec3(plane, 1.0);
  gl_Position = vec4(screen.xy * (2.0 * uUnit / uResolution), 0.0, screen.z);
  vPlane = plane;
  vSlot = gl_InstanceID;
}`;

const COMMON = `
uniform vec2 uResolution;
uniform vec2 uScale;
uniform float uUnit;
uniform mat3 uInverse;
uniform vec2 uCenter;
uniform int uCount;
uniform vec4 uShape[SLOTS];
uniform vec4 uFrame[SLOTS];
uniform vec4 uTint[SLOTS];
uniform vec4 uHover;
uniform vec2 uBounds;
uniform float uSplit;
uniform float uOpacity;

out vec4 fragColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float angleOf(vec2 v) {
  vec2 a = abs(v);
  float t = min(a.x, a.y) / max(max(a.x, a.y), 1e-6);
  float r = t * (0.5 + 0.1738 * (1.0 - t));
  return a.y > a.x ? 1.0 - r : r;
}

float nearness(vec2 plane) {
  vec2 offset = plane - uHover.xy;
  return uHover.z * exp(-dot(offset, offset) * uHover.w);
}

vec3 prismOf(vec3 tint) {
  return mix(tint, vec3(dot(tint, vec3(0.3333))), 0.65) * 0.85;
}

vec4 toneMap(vec3 light) {
  float peak = max(max(light.r, light.g), light.b);
  if (peak <= 0.0) return vec4(0.0);
  float level = 1.0 - exp(-peak);
  vec3 color = mix(light * (level / peak), vec3(level), smoothstep(1.4, 3.6, peak) * 0.4);
  return vec4(color, level);
}
`;

const GLOW = `
uniform vec4 uHalo;
uniform vec3 uRange;

float haloOf(float d) {
  float fall = exp(-d * uHalo.y);
  float tight = fall * fall;
  tight *= tight;
  float window = clamp(1.0 - (d - uRange.x) * uRange.y, 0.0, 1.0);
  return (uHalo.z * tight + uHalo.w * fall) * window * window;
}

void main() {
  vec3 projected = uInverse * vec3((gl_FragCoord.xy * uScale - 0.5 * uResolution) / uUnit, 1.0);
  vec2 plane = projected.xy / projected.z;
  vec2 base = plane - uCenter;
  float reach = length(base);
  if (projected.z <= 0.0 || reach < uBounds.x || reach > uBounds.y) {
    fragColor = vec4(0.0);
    return;
  }
  float boost = 1.0 + 1.6 * nearness(plane);
  float limit = uRange.z + uSplit;
  vec3 light = vec3(0.0);
  float alpha = 0.0;

  for (int i = 0; i < SLOTS; i++) {
    if (i >= uCount) break;
    vec4 shape = uShape[i];
    vec4 frame = uFrame[i];
    vec2 w = base - frame.xy;
    float len = length(w);
    float d = abs(len - shape.x);
    if (d > limit) continue;
    float a = angleOf(vec2(dot(w, frame.zw), frame.z * w.y - frame.w * w.x));
    if (a > shape.w) continue;
    float energy = shape.y * max(exp(-shape.z * a * a * a) - 0.002, 0.0) * boost;
    vec3 tint = uTint[i].rgb;
#ifdef PRISM
    float offset = uSplit * shape.x;
    vec3 halo = vec3(haloOf(abs(len - shape.x - offset)), haloOf(d), haloOf(abs(len - shape.x + offset)));
#else
    vec3 halo = vec3(haloOf(d));
#endif
#ifdef LIGHT
    float layer = clamp(energy * dot(halo, vec3(0.3333)), 0.0, 1.0);
    light = tint * layer + light * (1.0 - layer);
    alpha = layer + alpha * (1.0 - layer);
#else
#ifdef PRISM
    tint = prismOf(tint);
#endif
    light += tint * energy * halo;
#endif
  }
#ifdef LIGHT
  fragColor = vec4(light, alpha);
#elif defined(PACKED)
  fragColor = vec4(1.0 - exp(-light), 1.0);
#else
  fragColor = vec4(light, 1.0);
#endif
}`;

const COMPOSE = `
uniform sampler2D uGlow;
uniform float uGrain;
uniform float uTime;

void main() {
  vec4 glow = texture(uGlow, gl_FragCoord.xy / uResolution);
  float grain = 1.0;
  if (uGrain > 0.0) grain += uGrain * (hash(gl_FragCoord.xy + fract(uTime * 7.31) * 413.0) - 0.5) * 1.8;
  float dither = (hash(gl_FragCoord.xy) - 0.5) / 255.0;
#ifdef LIGHT
  float alpha = clamp(glow.a * grain, 0.0, 1.0);
  if (alpha <= 0.0) {
    fragColor = vec4(0.0);
    return;
  }
  vec3 ink = glow.rgb * grain;
  alpha = clamp(alpha + dither, 0.0, 1.0);
  fragColor = vec4(min(ink, vec3(alpha)), alpha) * uOpacity;
#else
#ifdef PACKED
  vec3 light = -log(1.0 - min(glow.rgb, vec3(0.9995))) * grain;
#else
  vec3 light = glow.rgb * grain;
#endif
  vec4 color = toneMap(light);
  if (color.a <= 0.0) {
    fragColor = vec4(0.0);
    return;
  }
  float alpha = clamp(color.a + dither, 0.0, 1.0);
  fragColor = vec4(min(color.rgb, vec3(alpha)), alpha) * uOpacity;
#endif
}`;

const LINE = `
flat in int vSlot;
in vec2 vPlane;
uniform float uWidth;

float coverage(float pixels, float halfWidth) {
  return clamp(max(halfWidth, 0.5) - pixels + 0.5, 0.0, 1.0) * min(halfWidth * 2.0, 1.0);
}

void main() {
  vec4 shape = uShape[vSlot];
  vec4 frame = uFrame[vSlot];
  vec4 tint = uTint[vSlot];
  vec2 w = vPlane - uCenter - frame.xy;
  float len = length(w);
  float stretch = 1.0 / max(length(vec2(dFdx(len), dFdy(len))), 1e-6);
  float a = angleOf(vec2(dot(w, frame.zw), frame.z * w.y - frame.w * w.x));
  float near = nearness(vPlane);
  float energy = shape.y * max(exp(-shape.z * a * a * a) - 0.002, 0.0) * (1.0 + 1.6 * near) * step(a, shape.w);
  float halfWidth = uWidth * (1.0 + 0.45 * near) * max(1.0 - a, 0.5) * tint.w;
  float pixels = abs(len - shape.x) * stretch;
#ifdef PRISM
  float offset = uSplit * shape.x;
  vec3 core = vec3(
    coverage(abs(len - shape.x - offset) * stretch, halfWidth),
    coverage(pixels, halfWidth),
    coverage(abs(len - shape.x + offset) * stretch, halfWidth)
  );
#else
  vec3 core = vec3(coverage(pixels, halfWidth));
#endif
#ifdef LIGHT
  float hot = core.g * clamp(1.0 - pixels / max(halfWidth * 0.35, 0.3), 0.0, 1.0);
  float layer = energy * max(max(core.r, core.g), core.b);
  if (layer <= 0.0) discard;
#ifdef PRISM
  vec3 color = clamp(1.0 - (1.0 - tint.rgb) * core * 1.4, 0.0, 1.0);
#else
  vec3 color = tint.rgb;
#endif
  color = mix(color, vec3(1.0), hot * 0.7);
  fragColor = vec4(color * layer, layer) * uOpacity;
#else
#ifdef PRISM
  vec4 color = toneMap(prismOf(tint.rgb) * energy * core * 1.7);
#else
  vec4 color = toneMap(tint.rgb * energy * core * 1.7);
#endif
  if (color.a <= 0.0) discard;
  fragColor = color * uOpacity;
#endif
}`;

const FRAGMENTS = { glow: GLOW, compose: COMPOSE, line: LINE } as const;
const PASSES = ["glow", "compose", "line"] as const;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const smoothstep = (from: number, to: number, value: number): number => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const pulseLife = (t: number): number =>
  Math.min(smoothstep(0, 0.7, t), 1 - smoothstep(0.5, 3.25, t));
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** "#a855f7" → [0.66, 0.33, 0.97]; anything unreadable falls back to the MagicRings purple. */
export function parseRingColor(value: string): Vec3 {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!hex?.[1]) return [0.66, 0.33, 0.97];
  const full = hex[1].length === 3 ? hex[1].replace(/./g, (d) => d + d) : hex[1];
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Vec3;
}

function shaderSource(body: string, flags: readonly string[]): string {
  return [
    "#version 300 es",
    "precision highp float;",
    `#define SLOTS ${String(SLOTS)}`,
    ...flags.map((f) => `#define ${f}`),
    body,
  ].join("\n");
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

function link(gl: WebGL2RenderingContext, vs: string, fs: string): LinkJob | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, vs);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fs);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (!vertex || !fragment || !program) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return { program, vertex, fragment };
}

function resolve(gl: WebGL2RenderingContext, job: LinkJob): Program | null {
  const { program } = job;
  const linked = Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
  gl.deleteShader(job.vertex);
  gl.deleteShader(job.fragment);
  if (!linked) {
    gl.deleteProgram(program);
    return null;
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  const count = Number(gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS));
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) uniforms[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

function invert(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    A,
    c * h - b * i,
    b * f - c * e,
    B,
    a * i - c * g,
    c * d - a * f,
    C,
    b * g - a * h,
    a * e - b * d,
  ].map((v) => v / det) as Mat3;
}

function planeFor(tiltX: number, tiltY: number): { forward: Mat3; inverse: Mat3 } {
  const ax = (tiltX * Math.PI) / 180;
  const ay = (tiltY * Math.PI) / 180;
  const cx = Math.cos(ax);
  const sx = Math.sin(ax);
  const cy = Math.cos(ay);
  const sy = Math.sin(ay);
  const forward: Mat3 = [cy, sy * sx, 0, 0, cx, 0, (sy * cx) / DEPTH, -sx / DEPTH, 1];
  return { forward, inverse: invert(forward) };
}

function project(m: Mat3, x: number, y: number): Vec3 {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w, w];
}

/** The engine's settings from the options, with the React Bits defaults. */
export function ringSettings(o: MagicRingsOptions): Settings {
  const light = (o.theme ?? "dark") === "light";
  const first = parseRingColor(o.color ?? "#a855f7");
  const second = parseRingColor(o.colorTwo ?? "#6366f1");
  const motion = o.motion && MOTIONS.includes(o.motion) ? o.motion : "pulse";
  return {
    color: light ? first : (first.map(toLinear) as Vec3),
    colorTwo: light ? second : (second.map(toLinear) as Vec3),
    ringCount: clamp(Math.round(o.ringCount ?? 6), 1, MAX_RINGS),
    motion,
    speed: Math.max(0, o.speed ?? 1),
    lineThickness: Math.max(0.25, o.lineThickness ?? 2),
    glow: clamp(o.glow ?? 1, 0, 3),
    baseRadius: Math.max(0.01, o.baseRadius ?? 0.35),
    radiusStep: Math.max(0, o.radiusStep ?? 0.1),
    expansion: o.expansion ?? 0.1,
    taper: Math.max(0.5, o.taper ?? 1.5),
    rotation: ((o.rotation ?? 0) * Math.PI) / 180,
    spin: o.spin ?? 0,
    tilt: clamp(o.tilt ?? 0, -80, 80),
    dispersion: clamp(o.dispersion ?? 0, 0, 1),
    grain: clamp(o.grain ?? 0, 0, 1),
    opacity: clamp(o.opacity ?? 1, 0, 1),
    followMouse: o.followMouse ?? false,
    mouseInfluence: o.mouseInfluence ?? 0.2,
    hoverScale: Math.max(0.5, o.hoverScale ?? 1.2),
    hoverIntensity: Math.max(0, o.hoverIntensity ?? 1),
    parallax: o.parallax ?? 0.05,
    clickBurst: o.clickBurst ?? true,
    intro: o.intro ?? true,
    light,
    maxRatio: clamp(o.maxDevicePixelRatio ?? 2, 0.5, 3),
  };
}

/** Software WebGL renderers: real but CPU-bound, so too costly for a decorative layer. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * True when WebGL runs on the CPU. Reads the unmasked renderer name where the browser exposes it;
 * where it does not, assume a GPU (the caveat flag on getContext already covers most cases).
 */
export function isSoftwareRenderer(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info") as {
    readonly UNMASKED_RENDERER_WEBGL: number;
  } | null;
  if (!info) return false;
  const renderer: unknown = gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  return typeof renderer === "string" && SOFTWARE_RENDERER.test(renderer);
}

/** True when the browser sends Save-Data (Network Information API; absent in some browsers). */
function saveDataRequested(): boolean {
  const connection = (
    navigator as Navigator & { readonly connection?: { readonly saveData?: boolean } }
  ).connection;
  return connection?.saveData === true;
}

/**
 * Starts the rings in `canvas`, sized to `container`. Returns a stop function. Pauses while the
 * container is off screen or the tab is hidden, and when nothing moves.
 */
export function mountMagicRings(
  container: HTMLElement,
  canvas: HTMLCanvasElement,
  options: MagicRingsOptions = {},
): StopMagicRings {
  const S = ringSettings(options);
  // `data-rings` says which path ran ("on" or "off"), for tests and debugging; never styling.
  const off = (): StopMagicRings => {
    container.dataset.rings = "off";
    return () => {
      delete container.dataset.rings;
    };
  };
  // Decoration only: skip it when the person asked the browser to save data.
  if (saveDataRequested()) return off();
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "default",
    // No GPU (software rendering such as SwiftShader) means every frame runs on the CPU and
    // blocks taps on cheap phones. Then there is no context, and the page shows the plain canvas.
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return off();
  // Chrome's SwiftShader fallback (blocklisted GPUs on cheap phones, headless Chrome) does not
  // trip the caveat above, yet it draws every frame on the CPU: 2.8 s of blocked main thread in a
  // Lighthouse run of the sign-in page. Stay off there too.
  if (isSoftwareRenderer(gl)) {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return off();
  }
  const parallel = gl.getExtension("KHR_parallel_shader_compile") as {
    readonly COMPLETION_STATUS_KHR: number;
  } | null;
  const variants = new Map<string, Variant>();
  const linked = (variant: Variant): boolean =>
    !parallel ||
    variant.jobs.every(
      (job) => !job || Boolean(gl.getProgramParameter(job.program, parallel.COMPLETION_STATUS_KHR)),
    );
  const settle = (variant: Variant): void => {
    variant.programs = variant.jobs.map((job) => (job ? resolve(gl, job) : null));
    variant.jobs = [];
    variant.pending = false;
  };
  const variantFor = (flags: readonly string[]): Variant => {
    const key = flags.join(",");
    let variant = variants.get(key);
    if (!variant) {
      const jobs = PASSES.map((name) =>
        link(
          gl,
          shaderSource(name === "line" ? STRIP : FULLSCREEN, flags),
          shaderSource(COMMON + FRAGMENTS[name], flags),
        ),
      );
      variant = { jobs, programs: [], pending: true };
      variants.set(key, variant);
      if (!parallel) settle(variant);
    }
    return variant;
  };
  if (!parallel && variantFor([]).programs.includes(null)) return off();

  const reduced =
    options.reducedMotion ?? window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const vao = gl.createVertexArray();
  const stripVao = gl.createVertexArray();
  const stripBuffer = gl.createBuffer();
  const strip = new Float32Array((SEGMENTS + 1) * 4);
  for (let si = 0; si <= SEGMENTS; si++) strip.set([si / SEGMENTS, -1, si / SEGMENTS, 1], si * 4);
  gl.bindVertexArray(stripVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, stripBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, strip, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const glowTexture = gl.createTexture();
  const glowBuffer = gl.createFramebuffer();
  const glowSize = { width: 0, height: 0 };
  let floatGlow = Boolean(gl.getExtension("EXT_color_buffer_float"));
  const shape = new Float32Array(SLOTS * 4);
  const frameData = new Float32Array(SLOTS * 4);
  const tints = new Float32Array(SLOTS * 4);
  const size = { width: 1, height: 1, ratio: 1, unit: 1 };
  const pointer = { x: 0, y: 0, inside: false, touch: false };
  const spring = { x: 0, y: 0, vx: 0, vy: 0, hover: 0, hoverVelocity: 0 };
  const bursts: { start: number; radius: number }[] = [];
  let introLive = S.intro && S.speed > 0 && !reduced;
  let time = introLive ? 0 : 1.6;
  let clock = 0;
  let raf = 0;
  let last = 0;
  let visible = true;
  let pageVisible = document.visibilityState !== "hidden";
  let lost = false;
  let stage: Variant | null = null;

  const select = (poll: boolean): boolean => {
    const flags: string[] = [];
    if (S.light) flags.push("LIGHT");
    if (S.dispersion > 0) flags.push("PRISM");
    if (!floatGlow) flags.push("PACKED");
    const next = variantFor(flags);
    if (poll && next.pending && linked(next)) settle(next);
    if (!next.pending) stage = next;
    return next.pending;
  };

  const resize = (): void => {
    const rect = container.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, S.maxRatio);
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    size.width = width;
    size.height = height;
    size.ratio = ratio;
    size.unit = Math.max(1, Math.min(width, height));
    const gw = Math.max(1, Math.ceil(width / 2));
    const gh = Math.max(1, Math.ceil(height / 2));
    if (glowSize.width === gw && glowSize.height === gh) return;
    glowSize.width = gw;
    glowSize.height = gh;
    const allocate = (useFloat: boolean): boolean => {
      gl.bindTexture(gl.TEXTURE_2D, glowTexture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        useFloat ? gl.RGBA16F : gl.RGBA8,
        gw,
        gh,
        0,
        gl.RGBA,
        useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        null,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, glowBuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glowTexture, 0);
      const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return complete;
    };
    if (!allocate(floatGlow)) {
      floatGlow = false;
      allocate(false);
    }
  };

  const ringState = (index: number, count: number): RingState => {
    const mix = count > 1 ? index / (count - 1) : 0;
    if (S.motion === "ripple") {
      const span = count * S.radiusStep + S.expansion;
      const period = CYCLE * Math.max(1, count) * 0.32;
      const phase = time / period + index / count;
      const progress = phase - Math.floor(phase);
      const born = time - progress * period >= -1e-4 || !introLive;
      const life = born ? smoothstep(0, 0.12, progress) * (1 - smoothstep(0.62, 1, progress)) : 0;
      return {
        radius: S.baseRadius + progress * span,
        life,
        virtual: progress * Math.max(1, count - 1),
        mix: progress,
        opening: 1,
      };
    }
    if (S.motion === "breathe") {
      const wave = Math.sin((time / 4) * Math.PI * 2 - index * 0.55);
      const rise = introLive ? smoothstep(index * 0.12, index * 0.12 + 0.9, time) : 1;
      return {
        radius: S.baseRadius + index * S.radiusStep + S.expansion * 0.5 * (1 + wave),
        life: (0.78 + 0.22 * wave) * rise,
        virtual: index,
        mix,
        opening: 1,
      };
    }
    const local = time - index * STAGGER;
    const t = ((local % CYCLE) + CYCLE) % CYCLE;
    return {
      radius: S.baseRadius + index * S.radiusStep + (1 - (1 - t / CYCLE) ** 2) * S.expansion,
      life: introLive && local < 0 ? 0 : pulseLife(t),
      virtual: index,
      mix,
      opening: introLive && local < CYCLE ? smoothstep(0, 0.9, local) : 1,
    };
  };

  const uniform = (program: Program, name: string): WebGLUniformLocation | null =>
    program.uniforms[name] ?? null;

  const render = (): void => {
    if (!stage) return;
    const count = S.ringCount;
    const hover = spring.hover;
    const still = reduced ? 0 : 1;
    const scale = 1 + (S.hoverScale - 1) * hover * still;
    const mouseX = spring.x * still;
    const mouseY = spring.y * still;
    const view = planeFor(S.tilt - mouseY * S.parallax * 260, mouseX * S.parallax * 260);
    const center: [number, number] = S.followMouse
      ? [mouseX * S.mouseInfluence, mouseY * S.mouseInfluence]
      : [0, 0];
    const spinBase = S.spin * time * 0.6;
    let slots = 0;
    let lowest = Infinity;
    let highest = 0;
    let shiftMax = 0;
    const place = (
      radius: number,
      life: number,
      cut: number,
      angle: number,
      shiftX: number,
      shiftY: number,
      mix: number,
      width: number,
    ): void => {
      if (life <= 0.002 || slots >= SLOTS) return;
      const gain = 10 * radius * cut * cut * cut;
      shape.set([radius, life, gain, gain > 6.2 ? Math.cbrt(6.2 / gain) : 2], slots * 4);
      frameData.set([shiftX, shiftY, Math.cos(angle), Math.sin(angle)], slots * 4);
      tints.set(
        [
          S.color[0] + (S.colorTwo[0] - S.color[0]) * mix,
          S.color[1] + (S.colorTwo[1] - S.color[1]) * mix,
          S.color[2] + (S.colorTwo[2] - S.color[2]) * mix,
          width,
        ],
        slots * 4,
      );
      lowest = Math.min(lowest, radius);
      highest = Math.max(highest, radius);
      shiftMax = Math.max(shiftMax, Math.hypot(shiftX, shiftY));
      slots++;
    };
    for (let index = 0; index < count; index++) {
      const state = ringState(index, count);
      let radius = state.radius * scale;
      let life = state.life;
      for (const burst of bursts) {
        const age = clock - burst.start;
        const wave = (burst.radius + age * BURST_SPEED) * scale;
        const fade = Math.max(0, 1 - age / BURST_LIFE) ** 1.5;
        const gap = (wave - radius) / 0.08;
        radius += 0.04 * Math.exp(-gap * gap) * fade;
        life = Math.min(1.6, life + 0.9 * Math.exp(-gap * gap * 1.6) * fade);
      }
      const cut = S.taper ** state.virtual / Math.max(0.08, state.opening);
      const angle = S.rotation + spinBase * (index % 2 ? -1 : 1) * (1 + index * 0.15);
      place(
        radius,
        life,
        cut,
        angle,
        index * S.parallax * mouseX,
        index * S.parallax * mouseY,
        state.mix,
        1,
      );
    }
    for (const burst of bursts) {
      const age = clock - burst.start;
      const fade = Math.max(0, 1 - age / BURST_LIFE) ** 1.5;
      place(
        (burst.radius + age * BURST_SPEED) * scale,
        1.5 * fade,
        0.85,
        S.rotation,
        0,
        0,
        clamp(age / BURST_LIFE, 0, 1),
        1.15,
      );
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!slots) return;
    const [glowProgram, composeProgram, lineProgram] = stage.programs;
    if (!glowProgram || !composeProgram || !lineProgram) return;
    const glowScale = (S.light ? 0.3 : 1) * (1 - S.dispersion * 0.45);
    const outer = 0.012 + 0.033 * S.glow;
    const innerAmount = 0.5 * Math.min(1, S.glow) * glowScale;
    const outerAmount = 0.9 * S.glow * glowScale;
    const range = outer * 4.5 + 0.008;
    const split = S.dispersion * 0.03;
    const margin = range + split * highest + shiftMax + 0.01;
    const width = S.lineThickness * size.ratio;
    const reach = width * (1 + 0.45 * S.hoverIntensity) * 1.15 + 1.5;
    const cursor = project(view.inverse, pointer.x, pointer.y);
    const shared = (program: Program): void => {
      gl.useProgram(program.program);
      gl.uniform2f(uniform(program, "uResolution"), canvas.width, canvas.height);
      gl.uniform1f(uniform(program, "uUnit"), size.unit);
      gl.uniform2f(uniform(program, "uCenter"), center[0], center[1]);
      gl.uniform1i(uniform(program, "uCount"), slots);
      gl.uniform4fv(uniform(program, "uShape"), shape);
      gl.uniform4fv(uniform(program, "uFrame"), frameData);
      gl.uniform4fv(uniform(program, "uTint"), tints);
      gl.uniform4f(
        uniform(program, "uHover"),
        cursor[0] - center[0],
        cursor[1] - center[1],
        hover * S.hoverIntensity,
        1 / 0.03,
      );
      gl.uniform1f(uniform(program, "uSplit"), split);
      gl.uniform1f(uniform(program, "uOpacity"), S.opacity);
    };
    gl.bindVertexArray(vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, glowBuffer);
    gl.viewport(0, 0, glowSize.width, glowSize.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    shared(glowProgram);
    gl.uniform2f(
      uniform(glowProgram, "uScale"),
      canvas.width / glowSize.width,
      canvas.height / glowSize.height,
    );
    gl.uniformMatrix3fv(uniform(glowProgram, "uInverse"), true, view.inverse);
    gl.uniform2f(uniform(glowProgram, "uBounds"), Math.max(0, lowest - margin), highest + margin);
    gl.uniform4f(uniform(glowProgram, "uHalo"), 0, 1 / outer, innerAmount, outerAmount);
    gl.uniform3f(uniform(glowProgram, "uRange"), range * 0.45, 1 / (range * 0.55), range);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    shared(composeProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, glowTexture);
    gl.uniform1i(uniform(composeProgram, "uGlow"), 0);
    gl.uniform1f(uniform(composeProgram, "uGrain"), S.grain);
    gl.uniform1f(uniform(composeProgram, "uTime"), clock);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    shared(lineProgram);
    gl.uniformMatrix3fv(uniform(lineProgram, "uForward"), true, view.forward);
    gl.uniform1f(uniform(lineProgram, "uReach"), reach);
    gl.uniform1f(uniform(lineProgram, "uWidth"), width);
    gl.enable(gl.BLEND);
    if (S.light) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    else gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(stripVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, slots);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  };

  const frame = (now: number): void => {
    raf = 0;
    if (lost) return;
    const waiting = select(true);
    if (!stage) {
      last = Math.max(last, now);
      if (visible && pageVisible) raf = window.requestAnimationFrame(frame);
      return;
    }
    const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
    last = Math.max(last, now);
    clock += dt;
    if (!reduced) time += dt * S.speed;
    const targetX = pointer.inside ? pointer.x / Math.max(1e-6, size.width / size.unit) : 0;
    const targetY = pointer.inside ? pointer.y / Math.max(1e-6, size.height / size.unit) : 0;
    const stiffness = 70;
    const damping = 2 * Math.sqrt(stiffness) * 0.9;
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let step = 0; step < steps; step++) {
      spring.vx += (stiffness * (targetX - spring.x) - damping * spring.vx) * h;
      spring.vy += (stiffness * (targetY - spring.y) - damping * spring.vy) * h;
      spring.x += spring.vx * h;
      spring.y += spring.vy * h;
      const hoverTarget = pointer.inside ? 1 : 0;
      spring.hoverVelocity +=
        (40 * (hoverTarget - spring.hover) - 2 * Math.sqrt(40) * spring.hoverVelocity) * h;
      spring.hover += spring.hoverVelocity * h;
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const burst = bursts[i];
      if (burst && clock - burst.start > BURST_LIFE) bursts.splice(i, 1);
    }
    if (introLive && time > (S.ringCount + 2) * STAGGER + CYCLE) introLive = false;
    render();
    const settling =
      Math.abs(spring.vx) + Math.abs(spring.vy) + Math.abs(spring.hoverVelocity) > 1e-4 ||
      Math.abs((pointer.inside ? 1 : 0) - spring.hover) > 1e-3;
    const busy = (S.speed > 0 && !reduced) || settling || bursts.length > 0 || introLive || waiting;
    if (busy && visible && pageVisible) raf = window.requestAnimationFrame(frame);
  };
  const wake = (): void => {
    if (raf || lost || !visible || !pageVisible) return;
    last = performance.now();
    raf = window.requestAnimationFrame(frame);
  };
  const refresh = (): void => {
    resize();
    select(false);
    render();
    wake();
  };
  const locate = (event: PointerEvent): { x: number; y: number; inside: boolean } => {
    const rect = container.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    const unit = Math.max(1, Math.min(rect.width, rect.height));
    return {
      x: (event.clientX - rect.left - rect.width / 2) / unit,
      y: (rect.top + rect.height / 2 - event.clientY) / unit,
      inside,
    };
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === "touch" && !pointer.touch) return;
    const spot = locate(event);
    pointer.x = spot.x;
    pointer.y = spot.y;
    pointer.inside = spot.inside;
    wake();
  };
  const onPointerDown = (event: PointerEvent): void => {
    const spot = locate(event);
    if (!spot.inside) return;
    pointer.x = spot.x;
    pointer.y = spot.y;
    pointer.inside = true;
    pointer.touch = event.pointerType === "touch";
    if (S.clickBurst && !reduced) {
      bursts.push({ start: clock, radius: Math.max(0.04, S.baseRadius * 0.45) });
      if (bursts.length > MAX_BURSTS) bursts.shift();
    }
    wake();
  };
  const onPointerUp = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") return;
    pointer.touch = false;
    pointer.inside = false;
    wake();
  };
  const onLeave = (): void => {
    pointer.inside = false;
    wake();
  };
  const onLost = (event: Event): void => {
    event.preventDefault();
    lost = true;
    window.cancelAnimationFrame(raf);
    raf = 0;
  };
  const onVisibility = (): void => {
    pageVisible = document.visibilityState !== "hidden";
    wake();
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  window.addEventListener("pointercancel", onPointerUp, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("webglcontextlost", onLost);
  const resizeObserver = new ResizeObserver(refresh);
  resizeObserver.observe(container);
  const intersection = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    wake();
  });
  intersection.observe(container);
  document.addEventListener("visibilitychange", onVisibility);
  resize();
  select(false);
  wake();
  container.dataset.rings = "on";

  return () => {
    delete container.dataset.rings;
    window.cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    intersection.disconnect();
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("webglcontextlost", onLost);
    if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
