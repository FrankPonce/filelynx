/**
 * Hero background: a slow tunnel of file "cards" drifting out of the dark towards
 * the viewer and passing around the headline. Monochrome, like the rest of the site.
 * Every card face is drawn procedurally on a canvas, so there are no image requests.
 */
import {
  CanvasTexture,
  Color,
  EdgesGeometry,
  Fog,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  TorusKnotGeometry,
  WebGLRenderer,
  type BufferGeometry,
  HalfFloatType,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

type Ink = CanvasRenderingContext2D;
type Painter = { label: string; w: number; h: number; draw: (g: Ink, w: number, h: number) => void };

const MONO = '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SANS = '"Figtree Variable", Figtree, system-ui, sans-serif';

// Deterministic pseudo-random, so the scene looks the same on every visit.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function lines(g: Ink, x: number, y: number, w: number, n: number, gap: number, widths: number[] = []) {
  for (let i = 0; i < n; i++) g.fillRect(x, y + i * gap, w * (widths[i % widths.length] ?? 0.6 + rnd() * 0.4), Math.max(2, gap * 0.28));
}

const PAINTERS: Painter[] = [
  {
    label: 'Q3-REVENUE.XLSX',
    w: 256,
    h: 320,
    draw(g, w) {
      const cols = 4,
        rows = 11,
        cw = (w - 40) / cols,
        rh = 20;
      g.globalAlpha = 0.5;
      for (let r = 0; r <= rows; r++) g.fillRect(20, 40 + r * rh, w - 40, 1);
      for (let c = 0; c <= cols; c++) g.fillRect(20 + c * cw, 40, 1, rows * rh);
      g.globalAlpha = 1;
      g.fillRect(20, 40, w - 40, rh);
      for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) if (rnd() > 0.25) g.fillRect(26 + c * cw, 47 + r * rh, cw * (0.3 + rnd() * 0.5), 5);
    },
  },
  {
    label: 'REEL-FINAL.MP4',
    w: 384,
    h: 230,
    draw(g, w, h) {
      g.globalAlpha = 0.9;
      for (let x = 14; x < w - 10; x += 26) {
        g.fillRect(x, 16, 14, 10);
        g.fillRect(x, h - 46, 14, 10);
      }
      g.globalAlpha = 0.35;
      for (let i = 0; i < 3; i++) g.fillRect(16 + i * ((w - 32) / 3), 36, (w - 32) / 3 - 8, h - 92);
      g.globalAlpha = 1;
      g.beginPath();
      g.moveTo(w / 2 - 14, h / 2 - 34);
      g.lineTo(w / 2 + 20, h / 2 - 14);
      g.lineTo(w / 2 - 14, h / 2 + 6);
      g.fill();
    },
  },
  {
    label: 'CAT.JPG',
    w: 256,
    h: 320,
    draw(g, w, h) {
      // Halftone portrait of a cat: silhouette sampled into dots.
      const s = document.createElement('canvas');
      s.width = 64;
      s.height = 64;
      const c = s.getContext('2d')!;
      const grad = c.createRadialGradient(32, 36, 4, 32, 36, 34);
      grad.addColorStop(0, '#fff');
      grad.addColorStop(1, '#333');
      c.fillStyle = grad;
      c.beginPath();
      c.ellipse(32, 38, 20, 17, 0, 0, Math.PI * 2);
      c.moveTo(14, 30);
      c.lineTo(17, 8);
      c.lineTo(28, 24);
      c.moveTo(50, 30);
      c.lineTo(47, 8);
      c.lineTo(36, 24);
      c.fill();
      c.fillStyle = '#000';
      c.beginPath();
      c.ellipse(25, 36, 3, 4.5, 0, 0, Math.PI * 2);
      c.ellipse(39, 36, 3, 4.5, 0, 0, Math.PI * 2);
      c.fill();
      c.fillRect(31, 44, 2, 3);
      const px = c.getImageData(0, 0, 64, 64).data;
      const cell = (w - 40) / 64;
      for (let y = 0; y < 64; y++)
        for (let x = 0; x < 64; x++) {
          const v = px[(y * 64 + x) * 4]! / 255;
          if (v < 0.08) continue;
          g.beginPath();
          g.arc(20 + x * cell + cell / 2, 30 + y * cell + cell / 2, (cell / 2) * Math.sqrt(v), 0, Math.PI * 2);
          g.fill();
        }
      g.globalAlpha = 0.4;
      g.fillRect(20, h - 70, w - 40, 1);
    },
  },
  {
    label: 'LANDING.PNG',
    w: 384,
    h: 260,
    draw(g, w) {
      g.globalAlpha = 0.5;
      g.fillRect(0, 34, w, 1);
      for (let i = 0; i < 3; i++) g.fillRect(16 + i * 12, 17, 6, 6);
      g.fillRect(70, 15, w - 140, 10);
      g.globalAlpha = 1;
      g.font = `900 30px ${SANS}`;
      g.fillText('SHIP FASTER.', 24, 86);
      g.globalAlpha = 0.55;
      lines(g, 24, 104, w * 0.55, 2, 14, [0.9, 0.6]);
      g.globalAlpha = 1;
      g.fillRect(24, 140, 96, 26);
      g.globalAlpha = 0.3;
      for (let i = 0; i < 3; i++) g.fillRect(24 + i * ((w - 48) / 3), 186, (w - 48) / 3 - 10, 50);
    },
  },
  {
    label: 'PASSPORT.JPG',
    w: 256,
    h: 320,
    draw(g, w, h) {
      g.globalAlpha = 0.5;
      g.strokeStyle = g.fillStyle;
      g.lineWidth = 2;
      g.strokeRect(48, 36, w - 96, 190);
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(w / 2, 108, 34, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.ellipse(w / 2, 226, 66, 52, 0, Math.PI, 0);
      g.fill();
      g.globalAlpha = 0.45;
      g.setLineDash([6, 6]);
      g.beginPath();
      g.moveTo(48, 70);
      g.lineTo(w - 48, 70);
      g.moveTo(48, 160);
      g.lineTo(w - 48, 160);
      g.stroke();
      g.setLineDash([]);
      g.font = `600 11px ${MONO}`;
      g.globalAlpha = 0.6;
      g.fillText('35 × 45 MM', 48, h - 56);
    },
  },
  {
    label: 'LOGO.SVG',
    w: 256,
    h: 256,
    draw(g, w, h) {
      g.beginPath();
      g.arc(w / 2, h / 2 - 12, 62, 0, Math.PI * 2);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      g.moveTo(w / 2 - 30, h / 2 + 18);
      g.lineTo(w / 2, h / 2 - 48);
      g.lineTo(w / 2 + 30, h / 2 + 18);
      g.fill();
      g.globalCompositeOperation = 'source-over';
    },
  },
  {
    label: 'ENCODE.TS',
    w: 320,
    h: 256,
    draw(g) {
      const code = ['import { encode } from "./gif";', '', 'export async function run(f) {', '  const frames = await read(f);', '  return encode(frames, {', '    colors: 256,', '    loop: 0,', '  });', '}'];
      g.font = `500 14px ${MONO}`;
      code.forEach((l, i) => {
        g.globalAlpha = l.startsWith('  ') ? 0.65 : 1;
        g.fillText(l, 20, 44 + i * 21);
      });
    },
  },
  {
    label: 'INTERVIEW.WAV',
    w: 384,
    h: 200,
    draw(g, w, h) {
      const mid = h / 2 - 8;
      for (let x = 16, i = 0; x < w - 16; x += 6, i++) {
        const a = Math.abs(Math.sin(i * 0.21) * Math.sin(i * 0.047) + (rnd() - 0.5) * 0.35);
        const bh = Math.max(2, a * (h - 70));
        g.fillRect(x, mid - bh / 2, 3, bh);
      }
    },
  },
  {
    label: 'MENU.PDF',
    w: 256,
    h: 330,
    draw(g, w) {
      g.font = `900 26px ${SANS}`;
      g.fillText('MENU', 24, 56);
      g.globalAlpha = 0.6;
      for (let i = 0; i < 6; i++) {
        g.fillRect(24, 84 + i * 36, (w - 48) * (0.4 + rnd() * 0.25), 5);
        g.fillRect(w - 60, 84 + i * 36, 36, 5);
        g.globalAlpha = 0.3;
        g.fillRect(24, 96 + i * 36, (w - 48) * 0.7, 3);
        g.globalAlpha = 0.6;
      }
    },
  },
  {
    label: 'WIFI.PNG',
    w: 256,
    h: 290,
    draw(g, w) {
      const n = 25,
        m = Math.floor((w - 56) / n),
        ox = (w - n * m) / 2,
        oy = 28;
      const finder = (x: number, y: number) => {
        g.fillRect(ox + x * m, oy + y * m, 7 * m, 7 * m);
        g.clearRect(ox + (x + 1) * m, oy + (y + 1) * m, 5 * m, 5 * m);
        g.fillRect(ox + (x + 2) * m, oy + (y + 2) * m, 3 * m, 3 * m);
      };
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const inFinder = (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
          if (!inFinder && rnd() > 0.52) g.fillRect(ox + x * m, oy + y * m, m, m);
        }
      finder(0, 0);
      finder(n - 7, 0);
      finder(0, n - 7);
    },
  },
  {
    label: 'DISPLAY.OTF',
    w: 256,
    h: 300,
    draw(g, w) {
      g.font = `900 120px ${SANS}`;
      g.fillText('Aa', 22, 150);
      g.globalAlpha = 0.5;
      g.font = `600 13px ${MONO}`;
      g.fillText('ABCDEFGHIJKLM', 24, 196);
      g.fillText('nopqrstuvwxyz', 24, 216);
      g.fillText('0123456789!?&', 24, 236);
      g.globalAlpha = 1;
      g.fillRect(24, 168, w - 48, 1);
    },
  },
  {
    label: 'ASSETS.ZIP',
    w: 256,
    h: 300,
    draw(g, w) {
      const x = w / 2 - 8;
      for (let y = 20; y < 150; y += 16) {
        g.fillRect(x + ((y / 16) % 2 ? 8 : 0), y, 8, 8);
      }
      g.fillRect(x - 6, 156, 28, 40);
      g.globalAlpha = 0.6;
      g.font = `600 12px ${MONO}`;
      ['icons/', 'fonts/', 'hero.webp', 'brand.pdf'].forEach((t, i) => g.fillText(t, 40, 222 + i * 17));
    },
  },
  {
    label: 'GROWTH.CSV',
    w: 320,
    h: 256,
    draw(g, w, h) {
      const n = 9,
        bw = (w - 60) / n;
      for (let i = 0; i < n; i++) {
        const bh = 30 + (i / n) * (h - 120) * (0.7 + rnd() * 0.3);
        g.globalAlpha = i === n - 1 ? 1 : 0.55;
        g.fillRect(30 + i * bw, h - 50 - bh, bw - 8, bh);
      }
      g.globalAlpha = 0.5;
      g.fillRect(24, h - 48, w - 48, 1);
    },
  },
  {
    label: 'CONFIG.JSON',
    w: 300,
    h: 256,
    draw(g) {
      g.font = `500 14px ${MONO}`;
      ['{', '  "name": "filelynx",', '  "local": true,', '  "uploads": 0,', '  "formats": [', '    "png", "pdf", "gif"', '  ]', '}'].forEach((l, i) => {
        g.globalAlpha = i === 0 || i === 7 ? 1 : 0.7;
        g.fillText(l, 22, 44 + i * 22);
      });
    },
  },
];

function cardTexture(p: Painter): CanvasTexture {
  const scale = 2;
  const c = document.createElement('canvas');
  c.width = p.w * scale;
  c.height = p.h * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  // Frame with the folded corner used by the FileLynx tiles.
  const fold = 26;
  g.globalAlpha = 0.55;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(1, 1);
  g.lineTo(p.w - fold, 1);
  g.lineTo(p.w - 1, fold);
  g.lineTo(p.w - 1, p.h - 1);
  g.lineTo(1, p.h - 1);
  g.closePath();
  g.stroke();
  g.beginPath();
  g.moveTo(p.w - fold, 1);
  g.lineTo(p.w - fold, fold);
  g.lineTo(p.w - 1, fold);
  g.stroke();
  g.globalAlpha = 1;
  g.save();
  p.draw(g, p.w, p.h);
  g.restore();
  g.globalAlpha = 0.7;
  g.font = `700 11px ${MONO}`;
  g.fillText(p.label, 16, p.h - 16);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

interface Flyer {
  obj: Group;
  speed: number;
  spin: number;
  angle: number;
  radius: number;
}

/** WebGL drawn by the CPU (no usable GPU): the scene would cost far more than it is worth. */
function isSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe/i.test(name);
}

export async function startHeroScene(canvas: HTMLCanvasElement): Promise<void> {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = matchMedia('(max-width: 720px)').matches;
  // Default power preference: a background effect should not wake a laptop's discrete GPU.
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'default', failIfMajorPerformanceCaveat: true });
  if (isSoftwareGl(renderer.getContext())) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw new Error('software WebGL');
  }
  let dpr = Math.min(devicePixelRatio, small ? 1.25 : 1.5);
  renderer.setPixelRatio(dpr);

  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, 0.1, 120);
  camera.position.set(0, 0, 10);
  const fog = new Fog(0x000000, 18, 70);
  scene.fog = fog;

  // Cinematic look: shallow depth of field (bokeh) focused mid-tunnel, plus a soft bloom
  // on the white linework. Phones get the plain render.
  // A multisampled, half-float target: without MSAA the thin lines alias as cards move,
  // and bloom turns that aliasing into flicker.
  const target = new WebGLRenderTarget(1, 1, { samples: 4, type: HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  // Phones render directly (antialiased canvas): no post-processing pipeline to alias.
  // Post-processing (bokeh + bloom) is switched off if the device cannot keep up; see `adapt`.
  let post = !small;
  const draw = (dt = 0) => (post ? composer.render(dt) : renderer.render(scene, camera));
  composer.addPass(new RenderPass(scene, camera));
  const bokeh = small ? null : new BokehPass(scene, camera, { focus: 17, aperture: 0.0025, maxblur: 0.006 });
  if (bokeh) composer.addPass(bokeh);
  const bloom = small ? null : new UnrealBloomPass(new Vector2(512, 512), 0.25, 0.35, 0.6);
  if (bloom) composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const ink = new Color();
  const paper = new Color();
  const inkMaterials: Array<MeshBasicMaterial | LineBasicMaterial> = [];
  const paperMaterials: MeshBasicMaterial[] = [];
  const applyTheme = () => {
    const light = document.documentElement.dataset.theme === 'light';
    ink.set(light ? 0x000000 : 0xffffff);
    paper.set(light ? 0xf2f2f2 : 0x070707);
    fog.color.set(light ? 0xffffff : 0x000000);
    renderer.setClearColor(fog.color, 1);
    inkMaterials.forEach((m) => m.color.copy(ink));
    paperMaterials.forEach((m) => m.color.copy(paper));
    // Bloom only makes sense for light-on-dark; black ink on white has nothing to glow.
    if (bloom) bloom.enabled = !light;
  };

  const textures = PAINTERS.map(cardTexture);
  const flyers: Flyer[] = [];
  const count = small ? 14 : 30;
  const DEPTH = 70;

  const makeCard = (i: number): Group => {
    const p = PAINTERS[i % PAINTERS.length]!;
    const k = 1 / 120;
    const geo = new PlaneGeometry(p.w * k, p.h * k);
    const group = new Group();
    const back = new MeshBasicMaterial({ color: paper, transparent: true, opacity: 0.92, fog: true });
    const face = new MeshBasicMaterial({ map: textures[i % textures.length]!, color: ink, transparent: true, fog: true, depthWrite: false });
    paperMaterials.push(back);
    inkMaterials.push(face);
    group.add(new Mesh(geo, back));
    const f = new Mesh(geo, face);
    f.position.z = 0.001;
    group.add(f);
    return group;
  };

  const makeSolid = (geo: BufferGeometry): Group => {
    const mat = new LineBasicMaterial({ color: ink, transparent: true, opacity: 0.8, fog: true });
    inkMaterials.push(mat);
    const g = new Group();
    g.add(new LineSegments(new EdgesGeometry(geo, 1), mat));
    return g;
  };

  const place = (f: Flyer, z: number) => {
    // A tunnel around the camera axis keeps the headline clear.
    f.angle = rnd() * Math.PI * 2;
    f.radius = (small ? 3.6 : 4.6) + rnd() * (small ? 3 : 6);
    f.obj.position.set(Math.cos(f.angle) * f.radius * 1.35, Math.sin(f.angle) * f.radius * 0.8, z);
    f.obj.rotation.set((rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.4);
  };

  for (let i = 0; i < count; i++) {
    const solid = i % 11 === 5 ? makeSolid(new IcosahedronGeometry(0.9, 1)) : i % 11 === 10 ? makeSolid(new TorusKnotGeometry(0.6, 0.2, 64, 8)) : null;
    const obj = solid ?? makeCard(i);
    const f: Flyer = { obj, speed: 1.1 + rnd() * 0.9, spin: (rnd() - 0.5) * (solid ? 0.6 : 0.12), angle: 0, radius: 0 };
    place(f, 8 - (i / count) * DEPTH);
    scene.add(obj);
    flyers.push(f);
  }
  applyTheme();
  const themeObserver = new MutationObserver(applyTheme);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  // Gentle parallax towards the pointer.
  let px = 0,
    py = 0,
    tx = 0,
    ty = 0;
  addEventListener('pointermove', (e) => {
    tx = (e.clientX / innerWidth - 0.5) * 2;
    ty = (e.clientY / innerHeight - 0.5) * 2;
  }, { passive: true });

  let running = false;
  let last = 0;
  // Adaptive quality: measure real frame times; if the device struggles, shed the costly
  // parts in steps (post-processing, then resolution) and finally settle on a still frame.
  let level = 0;
  let slow = 0;
  let samples = 0;
  const adapt = (ms: number) => {
    samples++;
    if (ms > 26) slow++;
    if (samples < 90) return;
    const struggling = slow / samples > 0.4;
    samples = 0;
    slow = 0;
    if (!struggling) return;
    level++;
    if (level === 1 && post) post = false;
    else if (level <= 2 && dpr > 1) {
      dpr = 1;
      renderer.setPixelRatio(dpr);
      resize();
    } else {
      // Still too slow: stop animating and keep the current frame.
      frozen = true;
      setRunning(false);
    }
  };
  let frozen = false;
  const frame = (t: number) => {
    if (!running) return;
    requestAnimationFrame(frame);
    // 60 fps is plenty for a backdrop; 120/144 Hz screens would otherwise double the work.
    if (t - last < 15.5) return;
    const ms = t - last;
    const dt = Math.min(0.05, ms / 1000 || 0.016);
    last = t;
    step(dt);
    draw(dt);
    adapt(ms);
  };
  // Scroll dolly: as the hero scrolls away the camera pushes into the tunnel and speeds up.
  let scroll = 0;
  const onScroll = () => {
    const r = canvas.getBoundingClientRect();
    scroll = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  let dolly = 0;
  const step = (dt: number) => {
    px += (tx - px) * 0.03;
    py += (ty - py) * 0.03;
    dolly += (scroll - dolly) * 0.08;
    camera.position.x = px * 0.6;
    camera.position.y = -py * 0.35;
    camera.position.z = 10 - dolly * 7;
    camera.fov = 38 + dolly * 14;
    camera.updateProjectionMatrix();
    camera.lookAt(px * -0.8, py * 0.5, -20);
    if (bokeh) (bokeh.uniforms as Record<string, { value: number }>)['focus']!.value = 17 - dolly * 6;
    const boost = 1 + dolly * 2.5;
    for (const f of flyers) {
      f.obj.position.z += f.speed * boost * dt;
      f.obj.rotation.y += f.spin * dt;
      f.obj.rotation.x += f.spin * 0.4 * dt;
      if (f.obj.position.z > 10.5) place(f, 10.5 - DEPTH);
    }
  };

  // Compile shaders without blocking the main thread where the browser supports it.
  await renderer.compileAsync(scene, camera).catch(() => undefined);
  canvas.classList.add('is-ready');
  if (reduced) {
    step(0);
    draw();
    return;
  }
  const setRunning = (on: boolean) => {
    if (frozen) on = false;
    if (on === running) return;
    running = on;
    if (on) {
      last = performance.now();
      requestAnimationFrame(frame);
    }
  };
  let visible = true;
  new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting;
    setRunning(visible && !document.hidden);
  }).observe(canvas);
  document.addEventListener('visibilitychange', () => setRunning(visible && !document.hidden));
  setRunning(true);
}
