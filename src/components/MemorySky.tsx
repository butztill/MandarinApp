import glass from '../assets/look/glas.webp';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CHARS, WORDS, shortGloss } from '../data';
import { useAppState } from '../lib/store';
import { shellRadius, skyLayout, skyState, type SkyStar } from '../lib/sky';
import { dueWords } from '../lib/srs';
import { navigate } from '../lib/router';
import { Icon } from './common';

/*
 * Gedächtnis-Himmel: gelernte Zeichen als Sterne in 3D.
 * Eigenes kleines WebGL statt einer 3D-Bibliothek: zwei Draw-Calls (Sterne + Linien), alles Bewegte rechnet die GPU.
 */

const VS_POINTS = `
attribute vec3 aPos; attribute vec2 aCell; attribute vec4 aData; attribute float aHi;
uniform mat3 uRot; uniform vec3 uTarget; uniform float uDist, uF, uAspect, uPx, uTime, uMaxPt, uR, uFocus;
varying vec3 vCol; varying vec3 vGlyph; varying vec2 vCell; varying float vHalo, vCore, vRing;
void main(){
  vec3 q = uRot * (aPos - uTarget);
  float depth = uDist - q.z;
  gl_Position = vec4(q.x * uF / uAspect, q.y * uF, 0.0, depth);
  // Rückseite der Kugel nur schwach, damit vorne die Zeichen lesbar bleiben
  float fog = clamp(0.5 + 0.5 * q.z / uR, 0.06, 1.0);
  float gfog = fog * fog;
  float r = aData.x; float ph = aData.z;
  // aData.w: Zeitpunkt des Aufleuchtens (< 0: keins); + 1000 = neu gelernt, war vorher eine Laterne
  float born = step(999.0, aData.w);
  float at = aData.w - born * 1000.0;
  float ign = aData.w < 0.0 ? 0.0 : uTime - at;
  float flash = ign > 0.0 ? (2.2 + born * 1.5) * exp(-ign * 1.6) : (aData.w >= 0.0 ? -0.6 : 0.0);
  float size = aData.y * (1.0 + 0.6 * max(flash, 0.0));
  vCell = aCell; vRing = 0.0; vCore = 0.0;
  if (r >= 0.0) {
    // gelernter Stern: warm und hell, solange er sitzt; kühl, schwach und flackernd, wenn er verblasst
    float b = 0.3 + 0.7 * pow(r, 1.6);
    if (r < 0.8) b *= 0.75 + 0.25 * sin(uTime * 2.7 + ph * 6.28);
    b = max(0.08, b + flash);
    vec3 warm = vec3(1.0, 0.78, 0.4); vec3 cool = vec3(0.36, 0.46, 1.0);
    vCol = mix(cool, warm, smoothstep(0.55, 0.95, r)) * b * fog;
    vGlyph = mix(vec3(0.62, 0.68, 1.0), vec3(1.0, 0.97, 0.9), smoothstep(0.55, 0.95, r)) * min(1.0, 0.45 + b) * gfog;
    vHalo = 0.22;
    if (born > 0.5 && ign < 1.2) {
      // Laterne wird zum Stern
      float k = smoothstep(0.0, 1.2, ign);
      float p = 0.55 + 0.45 * sin(uTime * 2.2 + ph * 6.28);
      vCol = mix(vec3(1.0, 0.25, 0.3) * 0.6 * p * fog, vCol, k);
      vGlyph = mix(vec3(1.0, 0.5, 0.5) * 0.7 * max(gfog, 0.25), vGlyph, k);
      vHalo = mix(0.6, 0.22, k) + (ign > 0.0 ? 0.8 * (1.0 - k) : 0.0);
    }
  } else if (r > -1.5) {
    // Sternenstaub: Zeichen, die noch vor dir liegen
    float tw = 0.7 + 0.3 * sin(uTime * 1.3 + ph * 40.0);
    vCol = vec3(0.55, 0.62, 1.0) * 0.32 * tw * fog;
    vGlyph = vec3(0.0); vHalo = 0.0; vCore = 1.0;
  } else if (r > -2.5) {
    // nächste Lektion: rote Laternen, die darauf warten, angezündet zu werden
    float p = 0.55 + 0.45 * sin(uTime * 2.2 + ph * 6.28);
    vCol = vec3(1.0, 0.25, 0.3) * 0.6 * p * fog;
    vGlyph = vec3(1.0, 0.5, 0.5) * (0.5 + 0.4 * p) * max(gfog, 0.25);
    vHalo = 0.6;
  } else {
    // Auswahlring
    vCol = vec3(1.0, 0.9, 0.7); vGlyph = vec3(0.0); vHalo = 0.0; vRing = 1.0;
    size *= 1.0 + 0.08 * sin(uTime * 4.0);
  }
  // Ist ein Zeichen gewählt, treten alle zurück, die nicht zu seinen Wörtern gehören
  float dim = 1.0 - 0.8 * uFocus * (1.0 - aHi);
  vCol *= dim; vGlyph *= dim;
  gl_PointSize = clamp(size * uF * uPx / depth, 1.5, uMaxPt);
}`;

const FS_POINTS = `
precision mediump float;
uniform sampler2D uAtlas; uniform float uCellInv;
varying vec3 vCol; varying vec3 vGlyph; varying vec2 vCell; varying float vHalo, vCore, vRing;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  vec3 col = vCol * (vHalo * exp(-r * r * 6.0) + vCore * exp(-r * r * 10.0));
  col += vCol * vRing * smoothstep(0.08, 0.0, abs(r - 0.86));
  if (vCell.x >= 0.0) {
    vec2 g = d / 0.6 + 0.5;
    if (g.x > 0.0 && g.x < 1.0 && g.y > 0.0 && g.y < 1.0) col += vGlyph * texture2D(uAtlas, (vCell + g) * uCellInv).a;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const VS_LINES = `
attribute vec3 aPos; attribute float aA;
uniform mat3 uRot; uniform vec3 uTarget; uniform float uDist, uF, uAspect, uR, uDim;
varying float vA;
void main(){
  vec3 q = uRot * (aPos - uTarget);
  float depth = uDist - q.z;
  gl_Position = vec4(q.x * uF / uAspect, q.y * uF, 0.0, depth);
  vA = aA * uDim * clamp(0.5 + 0.5 * q.z / uR, 0.05, 1.0);
}`;

const FS_LINES = `
precision mediump float;
varying float vA;
void main(){ gl_FragColor = vec4(vec3(1.0, 0.8, 0.5) * vA, 1.0); }`;

function compile(gl: WebGLRenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
  return p;
}

function rotation(yaw: number, pitch: number) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // erst um Y (yaw), dann um X (pitch); spaltenweise für WebGL
  return new Float32Array([cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]);
}

const SEEN_KEY = 'hanzi-sky-seen';
const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Props {
  full?: boolean;
  /** Startseite: als Glaskugel; Antippen öffnet den großen Himmel */
  orb?: boolean;
  /** Wörter der nächsten Lektion */
  nextWords?: string[];
}

export function MemorySky({ full = false, orb = false, nextWords = [] }: Props) {
  const srs = useAppState((s) => s.srs);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState<{ i: number; star: SkyStar | null } | null>(null);
  const selRef = useRef<number>(-1);
  const nextKey = nextWords.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sky = useMemo(() => skyState(srs, nextWords), [srs, nextKey]);
  const due = useMemo(() => dueWords().length, [srs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) {
      setFailed(true);
      return;
    }
    const L = skyLayout();
    const n = L.chars.length;
    const now = Date.now();
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(SEEN_KEY)) || 0;
      localStorage.setItem(SEEN_KEY, String(now));
    } catch {
      /* egal */
    }

    // Glyphen-Atlas nur für leuchtende Sterne und Laternen
    const glyphIdx = [...sky.stars.keys(), ...sky.ghosts];
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const cols = Math.max(1, Math.ceil(Math.sqrt(glyphIdx.length)));
    const cell = Math.max(24, Math.min(64, Math.floor(Math.min(maxTex, 4096) / cols)));
    const atlas = document.createElement('canvas');
    atlas.width = atlas.height = cols * cell;
    const ctx = atlas.getContext('2d')!;
    const hzFont = getComputedStyle(document.documentElement).getPropertyValue('--hz-font') || 'sans-serif';
    ctx.font = `${Math.round(cell * 0.8)}px ${hzFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    const cellOf = new Map<number, [number, number]>();
    glyphIdx.forEach((i, k) => {
      const cx = k % cols, cy = Math.floor(k / cols);
      cellOf.set(i, [cx, cy]);
      ctx.fillText(L.chars[i], cx * cell + cell / 2, cy * cell + cell * 0.53);
    });

    // Punkte: alle Zeichen (Staub, Stern oder Laterne) + 1 Auswahlring
    const total = n + 1;
    const posA = new Float32Array(total * 3);
    const cellA = new Float32Array(total * 2);
    const dataA = new Float32Array(total * 4);
    const ghostSet = new Set(sky.ghosts);
    const fresh = [...sky.stars.entries()].filter(([, s]) => seen && s.last > seen).sort((a, b) => a[1].last - b[1].last).slice(-60);
    // Neu gelernte Zeichen zuletzt und langsamer: die Laternen der Lektion gehen nacheinander auf
    const born = fresh.filter(([, s]) => s.born > seen);
    const rest = fresh.filter(([, s]) => !(s.born > seen));
    const igniteAt = new Map<number, number>();
    rest.forEach(([i], k) => igniteAt.set(i, 0.6 + k * 0.06));
    born.forEach(([i], k) => igniteAt.set(i, 1000 + 1.2 + rest.length * 0.06 + k * 0.35));
    let maxLevel = 1;
    for (const i of sky.ghosts) maxLevel = Math.max(maxLevel, L.level[i]);
    for (let i = 0; i < n; i++) {
      posA.set(L.pos.subarray(i * 3, i * 3 + 3), i * 3);
      const star = sky.stars.get(i);
      const c = cellOf.get(i);
      cellA[i * 2] = c ? c[0] : -1;
      cellA[i * 2 + 1] = c ? c[1] : -1;
      const ph = ((i * 0.6180339) % 1 + 1) % 1;
      if (star) {
        maxLevel = Math.max(maxLevel, L.level[i]);
        dataA.set([star.r, 0.2 + 0.03 * Math.sqrt(L.weight[i]), ph, igniteAt.get(i) ?? -1], i * 4);
      } else if (ghostSet.has(i)) dataA.set([-2, 0.26, ph, -1], i * 4);
      else dataA.set([-1, 0.04 + 0.01 * Math.sqrt(L.weight[i]), ph, -1], i * 4);
    }
    dataA.set([-3, 0.36, 0, -1], n * 4);
    cellA.set([-1, -1], n * 2);

    // Linien: Sternbilder aus gelernten Wörtern
    const lineA = new Float32Array(sky.links.length * 2 * 4);
    sky.links.forEach((l, k) => {
      const o = k * 8;
      lineA.set(L.pos.subarray(l.a * 3, l.a * 3 + 3), o);
      lineA.set(L.pos.subarray(l.b * 3, l.b * 3 + 3), o + 4);
      lineA[o + 3] = lineA[o + 7] = 0.08 + 0.32 * l.r * l.r;
    });

    let pProg: WebGLProgram, lProg: WebGLProgram;
    try {
      pProg = compile(gl, VS_POINTS, FS_POINTS);
      lProg = compile(gl, VS_LINES, FS_LINES);
    } catch (e) {
      console.warn('Sternenhimmel:', e);
      setFailed(true);
      return;
    }
    const buf = (data: Float32Array) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    };
    const bPos = buf(posA), bCell = buf(cellA), bData = buf(dataA), bLine = buf(lineA);
    // Sternbild der Wörter des gewählten Zeichens, hell nachgezeichnet
    const bHi = gl.createBuffer()!;
    let hiCount = 0;
    const hiA = new Float32Array(total);
    const bHiPts = buf(hiA);
    let focusAmt = 0;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const maxPt = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1] || 64;
    const U = (p: WebGLProgram, name: string) => gl.getUniformLocation(p, name);
    const A = (p: WebGLProgram, name: string) => gl.getAttribLocation(p, name);
    const attr = (p: WebGLProgram, name: string, b: WebGLBuffer, size: number, stride = 0, off = 0) => {
      const loc = A(p, name);
      if (loc < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
    };

    // Kamera
    const shell = shellRadius(maxLevel);
    const baseDist = shell * (full ? 3.4 : orb ? 2.75 : 2.35);
    const cam = { yaw: 0.6, pitch: 0.28, dist: baseDist, vy: 0, vp: 0, tx: 0, ty: 0, tz: 0 };
    // Blick dorthin, wo gerade etwas passiert: neu gelernte Zeichen, sonst die Laternen der nächsten Lektion
    const focus = born.length ? born.map(([i]) => i) : sky.ghosts.length ? sky.ghosts : fresh.map(([i]) => i);
    if (focus.length) {
      let fx = 0, fy = 0, fz = 0;
      for (const i of focus) {
        fx += L.pos[i * 3];
        fy += L.pos[i * 3 + 1];
        fz += L.pos[i * 3 + 2];
      }
      const len = Math.hypot(fx, fy, fz);
      if (len > 1e-3) {
        cam.yaw = Math.atan2(-fx, fz) - 0.25; // etwas versetzt, die Eigendrehung bringt sie in die Mitte
        cam.pitch = Math.max(-0.9, Math.min(0.9, Math.atan2(fy, Math.hypot(fx, fz))));
      }
    }
    const goal = { dist: baseDist, tx: 0, ty: 0, tz: 0, yaw: NaN, pitch: NaN };
    const tilt = { x: 0, y: 0 };
    const still = reducedMotion();
    let rot = rotation(cam.yaw, cam.pitch);
    let W = 1, H = 1, dpr = 1;
    const F = 1 / Math.tan((50 * Math.PI) / 360);

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, Math.round(canvas.clientWidth * dpr));
      H = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const t0 = performance.now();
    let raf = 0;
    let visible = true;
    let lastFrame = 0;
    let lastInput = 0;

    /** Nach so langer Ruhe bleibt das Bild stehen, bis man den Himmel wieder anfasst (spart Akku) */
    const sleepAfter = full ? 60000 : 15000;
    // Am PC fällt das Stocken der Eigendrehung im großen Himmel auf, dort läuft sie mit voller Bildrate
    const smooth = full && 'hanziDesktop' in window;
    const draw = (ms: number) => {
      raf = requestAnimationFrame(draw);
      const active = smooth || ms - lastInput < 1500 || ms - t0 < 6000;
      // im Ruhezustand reichen 20 Bilder pro Sekunde für die langsame Drehung
      if (!active && ms - lastFrame < 48) return;
      const dt = Math.min(0.05, (ms - (lastFrame || ms)) / 1000);
      lastFrame = ms;
      const t = (ms - t0) / 1000;
      if (!dragging) {
        cam.yaw += cam.vy;
        cam.pitch += cam.vp;
        cam.vy *= 0.93;
        cam.vp *= 0.93;
        if (!still && selRef.current < 0) cam.yaw += dt * 0.05;
      }
      cam.pitch = Math.max(-1.35, Math.min(1.35, cam.pitch));
      const k = 1 - Math.pow(0.02, dt);
      cam.dist += (goal.dist - cam.dist) * k;
      cam.tx += (goal.tx - cam.tx) * k;
      cam.ty += (goal.ty - cam.ty) * k;
      cam.tz += (goal.tz - cam.tz) * k;
      focusAmt += ((selRef.current >= 0 ? 1 : 0) - focusAmt) * Math.min(1, dt * 5);
      if (!Number.isNaN(goal.yaw) && !dragging) {
        // Kugel so drehen, dass der gewählte Stern vorne in der Mitte steht (kürzester Weg)
        const dy = Math.atan2(Math.sin(goal.yaw - cam.yaw), Math.cos(goal.yaw - cam.yaw));
        cam.yaw += dy * k;
        cam.pitch += (goal.pitch - cam.pitch) * k;
      }
      rot = rotation(cam.yaw + tilt.x, cam.pitch + tilt.y);

      gl.viewport(0, 0, W, H);
      if (orb) gl.clearColor(0.02, 0.075, 0.06, 1);
      else gl.clearColor(0.035, 0.04, 0.09, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const aspect = W / H;
      // Beim Heranfliegen an einen Stern zählt die Nähe zum Ziel, sonst die Kugel
      const fogR = shell * Math.min(1, Math.max(0.35, (cam.dist - 0.8) / baseDist));

      if (sky.links.length || hiCount) {
        gl.useProgram(lProg);
        gl.uniformMatrix3fv(U(lProg, 'uRot'), false, rot);
        gl.uniform3f(U(lProg, 'uTarget'), cam.tx, cam.ty, cam.tz);
        gl.uniform1f(U(lProg, 'uDist'), cam.dist);
        gl.uniform1f(U(lProg, 'uF'), F);
        gl.uniform1f(U(lProg, 'uAspect'), aspect);
        gl.uniform1f(U(lProg, 'uR'), fogR);
        gl.uniform1f(U(lProg, 'uDim'), 1 - 0.85 * focusAmt);
        attr(lProg, 'aPos', bLine, 3, 16, 0);
        attr(lProg, 'aA', bLine, 1, 16, 12);
        gl.drawArrays(gl.LINES, 0, sky.links.length * 2);
        if (hiCount) {
          gl.uniform1f(U(lProg, 'uDim'), focusAmt);
          attr(lProg, 'aPos', bHi, 3, 16, 0);
          attr(lProg, 'aA', bHi, 1, 16, 12);
          gl.drawArrays(gl.LINES, 0, hiCount);
          gl.drawArrays(gl.LINES, 0, hiCount);
        }
        gl.disableVertexAttribArray(A(lProg, 'aA'));
      }

      gl.useProgram(pProg);
      gl.uniformMatrix3fv(U(pProg, 'uRot'), false, rot);
      gl.uniform3f(U(pProg, 'uTarget'), cam.tx, cam.ty, cam.tz);
      gl.uniform1f(U(pProg, 'uDist'), cam.dist);
      gl.uniform1f(U(pProg, 'uF'), F);
      gl.uniform1f(U(pProg, 'uAspect'), aspect);
      gl.uniform1f(U(pProg, 'uPx'), H / 2);
      gl.uniform1f(U(pProg, 'uR'), fogR);
      gl.uniform1f(U(pProg, 'uFocus'), focusAmt);
      gl.uniform1f(U(pProg, 'uTime'), t);
      gl.uniform1f(U(pProg, 'uMaxPt'), maxPt);
      gl.uniform1f(U(pProg, 'uCellInv'), 1 / cols);
      gl.uniform1i(U(pProg, 'uAtlas'), 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      attr(pProg, 'aPos', bPos, 3);
      attr(pProg, 'aCell', bCell, 2);
      attr(pProg, 'aData', bData, 4);
      attr(pProg, 'aHi', bHiPts, 1);
      gl.drawArrays(gl.POINTS, 0, selRef.current >= 0 ? total : n);
      for (const nm of ['aPos', 'aCell', 'aData', 'aHi']) {
        const loc = A(pProg, nm);
        if (loc >= 0) gl.disableVertexAttribArray(loc);
      }
      if (!dragging && ms - lastInput > sleepAfter && ms - t0 > sleepAfter) stop();
    };
    const start = () => {
      if (!raf && visible && !document.hidden) {
        lastFrame = 0;
        raf = requestAnimationFrame(draw);
      }
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVis);
    const onLost = (e: Event) => {
      e.preventDefault();
      stop();
      setFailed(true);
    };
    canvas.addEventListener('webglcontextlost', onLost);

    // Bedienung: ziehen = drehen, zwei Finger / Mausrad = zoomen, tippen = Stern wählen
    const pointers = new Map<number, { x: number; y: number }>();
    let dragging = false;
    let downAt = { x: 0, y: 0, t: 0 };
    let pinch = 0;
    const select = (i: number) => {
      selRef.current = i;
      lastInput = performance.now();
      start();
      if (i < 0) {
        hiCount = 0;
        Object.assign(goal, { dist: baseDist, tx: 0, ty: 0, tz: 0, yaw: NaN, pitch: NaN });
        setSel(null);
        return;
      }
      posA.set(L.pos.subarray(i * 3, i * 3 + 3), n * 3);
      gl.bindBuffer(gl.ARRAY_BUFFER, bPos);
      gl.bufferSubData(gl.ARRAY_BUFFER, n * 3 * 4, posA.subarray(n * 3));
      const hi: number[] = [];
      for (const w of sky.stars.get(i)?.words || []) {
        const idx = [...WORDS[w].h].map((c) => L.index.get(c)).filter((x): x is number => x !== undefined);
        for (let k = 1; k < idx.length; k++)
          for (const j of [idx[k - 1], idx[k]]) hi.push(L.pos[j * 3], L.pos[j * 3 + 1], L.pos[j * 3 + 2], 0.9);
      }
      hiCount = hi.length / 4;
      hiA.fill(0);
      hiA[i] = 1;
      hiA[n] = 1;
      for (const w of sky.stars.get(i)?.words || []) for (const c of WORDS[w].h) if (L.index.has(c)) hiA[L.index.get(c)!] = 1;
      gl.bindBuffer(gl.ARRAY_BUFFER, bHiPts);
      gl.bufferData(gl.ARRAY_BUFFER, hiA, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bHi);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(hi.length ? hi : [0, 0, 0, 0]), gl.DYNAMIC_DRAW);
      const px = L.pos[i * 3], py = L.pos[i * 3 + 1], pz = L.pos[i * 3 + 2];
      const pr = Math.hypot(px, py, pz);
      Object.assign(goal, {
        dist: Math.max(pr * 2.1, shell * (full ? 2.6 : 2.0)),
        tx: 0,
        ty: 0,
        tz: 0,
        yaw: Math.atan2(-px, pz),
        // Auf dem Startbildschirm etwas tiefer, damit die Infokarte den Stern nicht verdeckt
        pitch: Math.atan2(py, Math.hypot(px, pz)) - (full ? 0.18 : 0.3),
      });
      setSel({ i, star: sky.stars.get(i) || null });
    };
    const pick = (px: number, py: number) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((px - rect.left) / rect.width) * 2 - 1;
      const y = 1 - ((py - rect.top) / rect.height) * 2;
      const aspect = rect.width / rect.height;
      let best = -1;
      let bestD = (34 / rect.height) * 2;
      const cand = [...sky.stars.keys(), ...sky.ghosts];
      for (const i of cand) {
        const ax = L.pos[i * 3] - cam.tx, ay = L.pos[i * 3 + 1] - cam.ty, az = L.pos[i * 3 + 2] - cam.tz;
        const qx = rot[0] * ax + rot[3] * ay + rot[6] * az;
        const qy = rot[1] * ax + rot[4] * ay + rot[7] * az;
        const qz = rot[2] * ax + rot[5] * ay + rot[8] * az;
        const depth = cam.dist - qz;
        if (depth < 0.1) continue;
        const sx = (qx * F) / aspect / depth, sy = (qy * F) / depth;
        const d = Math.hypot((sx - x) * aspect, sy - y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      select(best === selRef.current ? -1 : best);
    };
    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      lastInput = performance.now();
      start();
      if (pointers.size === 1) {
        downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
        dragging = true;
        cam.vy = cam.vp = 0;
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const onMove = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      lastInput = performance.now();
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 1 && dragging) {
        const s = 3.2 / canvas.clientHeight;
        cam.yaw += dx * s;
        cam.vy = dx * s;
        goal.yaw = goal.pitch = NaN;
        if (full || e.pointerType === 'mouse') {
          cam.pitch += dy * s;
          cam.vp = dy * s;
        }
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) goal.dist = Math.max(1.2, Math.min(8, goal.dist * (pinch / d)));
        cam.dist = goal.dist;
        pinch = d;
      }
    };
    const onUp = (e: PointerEvent) => {
      const was = pointers.size;
      pointers.delete(e.pointerId);
      if (pointers.size === 0) dragging = false;
      if (was === 1 && e.type === 'pointerup' && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 8 && performance.now() - downAt.t < 400) {
        cam.vy = cam.vp = 0;
        if (orb) navigate('/sky');
        else pick(e.clientX, e.clientY);
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!full) return;
      e.preventDefault();
      lastInput = performance.now();
      start();
      goal.dist = Math.max(1.2, Math.min(8, goal.dist * Math.exp(e.deltaY * 0.001)));
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null || still) return;
      tilt.x = Math.max(-0.25, Math.min(0.25, (e.gamma / 90) * 0.5));
      tilt.y = Math.max(-0.2, Math.min(0.2, ((e.beta - 45) / 90) * 0.4));
    };
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    // Neigen nur im Vollbild: der Lagesensor kostet sonst auf der Startseite dauerhaft Strom
    if (full && !still) window.addEventListener('deviceorientation', onTilt);
    (canvas as unknown as { __select?: (i: number) => void }).__select = select;
    start();

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('deviceorientation', onTilt);
      gl.deleteBuffer(bPos);
      gl.deleteBuffer(bCell);
      gl.deleteBuffer(bData);
      gl.deleteBuffer(bLine);
      gl.deleteBuffer(bHi);
      gl.deleteBuffer(bHiPts);
      gl.deleteTexture(tex);
      gl.deleteProgram(pProg);
      gl.deleteProgram(lProg);
      selRef.current = -1;
    };
  }, [sky, full, orb]);

  const lit = sky.stars.size;
  if (orb)
    return (
      <div className="orb-wrap">
        <div className="orb">
          {!failed && <canvas ref={canvasRef} className="sky-canvas" aria-hidden />}
          <img className="orb-glass" src={glass} alt="" draggable={false} />
        </div>
        <button className="orb-caption" onClick={() => navigate('/sky')}>
          {lit ? (
            <>
              {lit} {lit === 1 ? 'Zeichen leuchtet' : 'Zeichen leuchten'}
              {sky.fading > 0 && ` · ${sky.fading} verblassen`}
            </>
          ) : (
            'Hier leuchten bald deine Zeichen'
          )}
          <Icon name="chev" size={14} />
        </button>
      </div>
    );
  if (failed) return null;
  const closeSel = () => (canvasRef.current as unknown as { __select?: (i: number) => void })?.__select?.(-1);
  const selChar = sel ? skyLayout().chars[sel.i] : '';
  const info = selChar ? CHARS[selChar] : undefined;

  return (
    <div className={`sky ${full ? 'sky-full' : ''}`}>
      <canvas ref={canvasRef} className="sky-canvas" aria-label="Gedächtnis-Himmel: deine gelernten Zeichen als Sterne" />
      <div className="sky-top">
        <div className="sky-count">
          {lit ? (
            <>
              <strong>{lit}</strong> {lit === 1 ? 'Zeichen leuchtet' : 'Zeichen leuchten'}
              {sky.fading > 0 && <span className="sky-fade"> · {sky.fading} verblassen</span>}
            </>
          ) : (
            'Dein Himmel ist noch dunkel'
          )}
        </div>
        {!full && (
          <button className="sky-btn" onClick={() => navigate('/sky')} aria-label="Himmel groß ansehen">
            <Icon name="expand" size={18} />
          </button>
        )}
      </div>
      {!lit && !sel && <div className="sky-hint">Jedes Zeichen, das du lernst, wird hier ein Stern. Die roten Laternen sind deine nächste Lektion.</div>}
      {due > 0 && !sel && (
        <button className="sky-refresh" onClick={() => navigate('/learn/today')}>
          <Icon name="refresh" size={16} /> {due} auffrischen
        </button>
      )}
      {sel && (
        <div className="sky-card" onClick={(e) => e.stopPropagation()}>
          <button className="sky-close" onClick={closeSel} aria-label="Schließen">
            <Icon name="close" size={16} />
          </button>
          <div className="row gap">
            <span className="hz sky-card-hz" lang="zh-CN">{selChar}</span>
            <div className="sky-card-text">
              <div className="sky-card-py">{info?.p?.[0]}</div>
              <div className="small">{info?.g ? shortGloss(info.g) : ''}</div>
              {sel.star ? (
                <div className="sky-meter" title="So sicher sitzt das Zeichen gerade">
                  <span style={{ width: `${Math.round(sel.star.r * 100)}%` }} />
                </div>
              ) : (
                <div className="tiny sky-next">Kommt in deiner nächsten Lektion</div>
              )}
            </div>
          </div>
          {sel.star && (
            <div className="sky-words">
              {sel.star.words.slice(0, 4).map((w) => (
                <button key={w} className="sky-word" onClick={() => navigate(`/word/${encodeURIComponent(w)}`)}>
                  <span className="hz" lang="zh-CN">{WORDS[w].h}</span> <span className="tiny">{shortGloss(WORDS[w].g)}</span>
                </button>
              ))}
            </div>
          )}
          <button className="btn btn-sm sky-open" onClick={() => navigate(`/char/${encodeURIComponent(selChar)}`)}>
            Zeichen ansehen <Icon name="chev" size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
