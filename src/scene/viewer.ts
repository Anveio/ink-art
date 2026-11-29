// Live preview of a scene in the browser (WebGL2). The same scene data that the pencil pipeline
// draws is compiled to GLSL and ray-marched on the GPU; resolved curves (eyes, hair lines, the
// chart) are drawn over it with depth testing. Detail follows the camera exactly as it does for
// a panel, so moving in shows what a close-up panel would draw.
import type { Camera } from './camera.ts';
import { cameraBasis } from './camera.ts';
import { type V3, add, cross, normalize, scale, sub } from './math.ts';
import { type Node, type Resolved, resolve } from './scene.ts';
import { compileGLSL } from './sdf.ts';

export interface ViewerOpts {
  /** Build the scene (effects applied) for the current settings. */
  build: () => Node;
  /** Panel height in page mm, so detail matches the panel's. */
  panelHeight: number;
  detail: () => number;
  onResolve?: (r: Resolved, cam: Camera) => void;
}

const VERT = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const fragFor = (sceneGlsl: string) => `#version 300 es
precision highp float;
uniform vec3 uEye, uRight, uUp, uFwd, uLight;
uniform float uF, uNear, uFar;
uniform vec2 uRes;
uniform vec3 uColors[96];
out vec4 frag;
${sceneGlsl}
void main() {
  vec2 c = gl_FragCoord.xy - uRes * 0.5;
  vec3 rd = normalize(uRight * c.x + uUp * c.y + uFwd * uF);
  float t = 0.5, id = -1.0; bool hit = false;
  for (int i = 0; i < 220; i++) {
    float d = sceneDist(uEye + rd * t, id);
    if (d < 0.0005 * t + 0.002) { hit = true; break; }
    t += d;
    if (t > uFar) break;
  }
  if (!hit) { frag = vec4(0.93, 0.92, 0.89, 1.0); gl_FragDepth = 1.0; return; }
  vec3 p = uEye + rd * t;
  float h = max(0.003, 0.001 * t), q;
  vec3 n = normalize(vec3(1,-1,-1) * sceneDist(p + vec3(h,-h,-h), q) + vec3(-1,-1,1) * sceneDist(p + vec3(-h,-h,h), q) + vec3(-1,1,-1) * sceneDist(p + vec3(-h,h,-h), q) + vec3(1,1,1) * sceneDist(p + vec3(h,h,h), q));
  float diff = max(dot(n, uLight), 0.0);
  float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  vec3 base = uColors[int(id)];
  vec3 col = base * (0.42 + 0.58 * diff) + rim * 0.18;
  frag = vec4(col, 1.0);
  float zc = dot(p - uEye, uFwd);
  gl_FragDepth = clamp((zc - uNear) / (uFar - uNear), 0.0, 1.0);
}`;

const LINE_VERT = `#version 300 es
in vec3 p;
uniform vec3 uEye, uRight, uUp, uFwd;
uniform float uF, uNear, uFar;
uniform vec2 uRes;
void main() {
  vec3 r = p - uEye;
  float z = max(dot(r, uFwd), 0.01);
  vec2 s = vec2(dot(r, uRight), dot(r, uUp)) * uF / z / (uRes * 0.5);
  float d = (z - uNear) / (uFar - uNear) - 0.8 / (uFar - uNear);
  gl_Position = vec4(s * z, (2.0 * d - 1.0) * z, z);
}`;
const LINE_FRAG = `#version 300 es
precision highp float; uniform vec3 uInk; out vec4 frag; void main() { frag = vec4(uInk, 1.0); }`;

function compile(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error');
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link error');
  return p;
}

/** A colour per line set, soft and distinct, so you can see what will be drawn as one family. */
function setColor(set: string): V3 {
  const fam = set.split(':')[0];
  const known: Record<string, V3> = { skin: [0.95, 0.8, 0.72], dress: [0.36, 0.42, 0.62], hair: [0.48, 0.36, 0.3], belt: [0.2, 0.2, 0.24], room: [0.86, 0.85, 0.8], table: [0.62, 0.5, 0.38], mug: [0.92, 0.92, 0.95], papers: [0.98, 0.98, 0.96] };
  if (known[fam]) return known[fam];
  let h = 0;
  for (const c of fam) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = (h % 360) * Math.PI / 180;
  return [0.65 + 0.25 * Math.cos(a), 0.65 + 0.25 * Math.cos(a - 2.1), 0.65 + 0.25 * Math.cos(a + 2.1)];
}

export class Orbit {
  yaw = 0; pitch = 0; dist = 1; target: V3 = [0, 0, 0]; fov = 30;
  static from(c: Camera) {
    const o = new Orbit();
    const d = sub(c.pos, c.target);
    o.dist = Math.hypot(d[0], d[1], d[2]);
    o.yaw = Math.atan2(d[0], d[2]);
    o.pitch = Math.asin(d[1] / o.dist);
    o.target = c.target; o.fov = c.fov;
    return o;
  }
  pos(): V3 {
    const cp = Math.cos(this.pitch);
    return add(this.target, scale([Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp], this.dist));
  }
}

export function mountViewer(canvas: HTMLCanvasElement, orbit: Orbit, o: ViewerOpts) {
  const gl = canvas.getContext('webgl2', { antialias: true });
  if (!gl) throw new Error('This browser has no WebGL2.');
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const lineProg = compile(gl, LINE_VERT, LINE_FRAG);
  const lineBuf = gl.createBuffer()!;
  let prog: WebGLProgram | null = null, glslKey = '';
  let runs: { start: number; count: number }[] = [];
  let colors = new Float32Array(96 * 3);
  let dirty = true;

  const camera = (): Camera => {
    const h = o.panelHeight, w = (h * canvas.width) / canvas.height;
    return { pos: orbit.pos(), target: orbit.target, fov: orbit.fov, rect: [0, 0, w, h] };
  };

  const rebuild = () => {
    const cam = camera();
    const r = resolve(o.build(), cam, { detail: o.detail() });
    const glsl = compileGLSL(r.parts.map((p) => p.sdf));
    if (glsl !== glslKey) { prog = compile(gl, VERT, fragFor(glsl)); glslKey = glsl; }
    colors = new Float32Array(96 * 3);
    r.parts.slice(0, 96).forEach((p, i) => colors.set(setColor(p.ink.set).map((c) => c * (1 - 0.8 * (p.ink.fill ?? 0))), i * 3));
    const pts: number[] = [];
    runs = [];
    for (const c of r.curves) {
      runs.push({ start: pts.length / 3, count: c.pts.length + (c.closed ? 1 : 0) });
      for (const q of c.pts) pts.push(q[0], q[1], q[2]);
      if (c.closed) pts.push(c.pts[0][0], c.pts[0][1], c.pts[0][2]);
    }
    // Accents (patches of tone) show as their outline.
    for (const a of r.accents) {
      runs.push({ start: pts.length / 3, count: 33 });
      for (let k = 0; k <= 32; k++) { const t = (k / 32) * Math.PI * 2; pts.push(a.at[0] + a.u[0] * Math.cos(t) + a.v[0] * Math.sin(t), a.at[1] + a.u[1] * Math.cos(t) + a.v[1] * Math.sin(t), a.at[2] + a.u[2] * Math.cos(t) + a.v[2] * Math.sin(t)); }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
    o.onResolve?.(r, cam);
  };

  let resolveTimer = 0;
  const changed = (now = false) => {
    dirty = true;
    clearTimeout(resolveTimer);
    if (now) rebuild(); else resolveTimer = window.setTimeout(() => { rebuild(); dirty = true; }, 120);
  };

  const frame = () => {
    requestAnimationFrame(frame);
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; dirty = true; }
    if (!dirty || !prog) return;
    dirty = false;
    const cam = camera();
    const B = cameraBasis(cam);
    const F = (H / 2) / Math.tan((cam.fov * Math.PI) / 360);
    const near = 1, far = 2500;
    const light = normalize([-0.45, 0.65, 0.62]);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const set = (p: WebGLProgram) => {
      gl.useProgram(p);
      const u = (n: string) => gl.getUniformLocation(p, n);
      gl.uniform3fv(u('uEye'), cam.pos); gl.uniform3fv(u('uRight'), B.right); gl.uniform3fv(u('uUp'), B.up); gl.uniform3fv(u('uFwd'), B.fwd);
      gl.uniform1f(u('uF'), F); gl.uniform1f(u('uNear'), near); gl.uniform1f(u('uFar'), far); gl.uniform2f(u('uRes'), W, H);
      return u;
    };
    let u = set(prog);
    gl.uniform3fv(u('uLight'), light);
    gl.uniform3fv(u('uColors'), colors);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const la = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
    gl.depthFunc(gl.ALWAYS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(la);
    u = set(lineProg);
    gl.uniform3fv(u('uInk'), [0.12, 0.12, 0.16]);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    const pa = gl.getAttribLocation(lineProg, 'p');
    gl.enableVertexAttribArray(pa); gl.vertexAttribPointer(pa, 3, gl.FLOAT, false, 0, 0);
    gl.depthFunc(gl.LEQUAL);
    for (const r of runs) gl.drawArrays(gl.LINE_STRIP, r.start, r.count);
    gl.disableVertexAttribArray(pa);
  };

  // Orbit: drag to turn, wheel or pinch to move in, shift-drag (or two fingers) to pan.
  const pointers = new Map<number, [number, number]>();
  let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); });
  const end = (e: PointerEvent) => { pointers.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) orbit.dist = Math.max(15, Math.min(900, orbit.dist * (pinch / d)));
      pinch = d;
      pan(dx / 2, dy / 2);
    } else if (e.shiftKey) pan(dx, dy);
    else {
      orbit.yaw -= dx * 0.005;
      orbit.pitch = Math.max(-1.2, Math.min(1.2, orbit.pitch + dy * 0.005));
    }
    changed();
  });
  const pan = (dx: number, dy: number) => {
    const B = cameraBasis(camera());
    const k = (orbit.dist * Math.tan((orbit.fov * Math.PI) / 360) * 2) / canvas.clientHeight;
    orbit.target = add(orbit.target, add(scale(B.right, -dx * k), scale(B.up, dy * k)));
  };
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.dist = Math.max(15, Math.min(900, orbit.dist * Math.exp(e.deltaY * 0.001))); changed(); }, { passive: false });

  rebuild();
  requestAnimationFrame(frame);
  return { changed, rebuild: () => changed(true) };
}

export { cross };
