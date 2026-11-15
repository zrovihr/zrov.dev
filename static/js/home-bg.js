// METALHEART BACKGROUND: one chrome object behind the page, replaces the cogwork canvas.
// Look sources (Aesthetics Wiki "Metalheart" gallery): spiky chrome core + light beams
// (Metalheart_4 green Depthcore piece, Metalheart_2 / _1), chrome tendrils (Tumblr_p6uq1tieZs1v0jfsto3,
// teal tendrils), "blurry dark background" (wiki Visuals text).
// Method: three.js r160 (MIT). Chrome = MeshStandardMaterial metalness 1 + PMREM environment map built
// from a dark room with emissive strips (three.js PMREMGenerator.fromScene); glow = UnrealBloomPass.
// Spikes: vertices of a dense icosphere pushed out along their normal by pow(dot(n, spikeDir), sharpness).
// per Zan: background piece, pointer-events none, sits under the panels like cogwork did (z-index 1).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const canvas = document.getElementById('mhBg');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const GREEN = 0x2eff4e; // site.css --phosphor

// deterministic RNG so every visit shows the same sculpture (mulberry32, public-domain snippet)
function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = 0x2eff4e; // shown on the entity monitor
const SPIKES = 26;
const rand = rng(SEED);
const between = (a, b) => a + (b - a) * rand();

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
} catch (e) {
  canvas.remove(); // no WebGL: page keeps its plain dark body background
  throw e;
}
// PERF: a background under blurred panels does not need retina pixels; 1x is my pick
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.75; // my pick: background must stay darker than panel text

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020604);
scene.fog = new THREE.FogExp2(0x020604, 0.06);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
camera.position.set(0, 0, 9);

// ---- environment the chrome reflects: dark room, white + green light strips ----
function buildEnv() {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0x030805, side: THREE.BackSide })));
  const strip = (w, h, color, intensity, pos, rotY, rotZ) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
    m.position.set(...pos); m.rotation.y = rotY; m.rotation.z = rotZ; m.lookAt(0, 0, 0);
    m.rotateZ(rotZ);
    env.add(m);
  };
  strip(14, 1.2, 0xffffff, 6, [0, 9, 4], 0, 0.3);      // hard white key strip (white beams in the refs)
  strip(10, 0.6, 0xffffff, 3, [-8, -3, 6], 0, 1.1);
  strip(16, 3, GREEN, 4, [7, 1, -6], 0, -0.6);         // green fill: the green Depthcore chrome
  strip(12, 2, GREEN, 2.5, [-6, -7, -4], 0, 0.4);
  strip(6, 6, 0x0a2a10, 1, [0, 0, -12], 0, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  return tex;
}
const envMap = buildEnv();

const chrome = new THREE.MeshStandardMaterial({
  color: 0xc8d8cc, metalness: 1.0, roughness: 0.12, envMap, envMapIntensity: 1.1,
});

// ---- spiky core ----
function spikyCore() {
  const geo = new THREE.IcosahedronGeometry(1, 48);
  const pos = geo.attributes.position;
  const spikes = [];
  for (let i = 0; i < SPIKES; i++) {
    const d = new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize();
    spikes.push({ d, len: between(0.6, 2.6), sharp: between(40, 260) });
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let push = 0;
    for (const s of spikes) push = Math.max(push, s.len * Math.pow(Math.max(0, v.dot(s.d)), s.sharp));
    v.multiplyScalar(1 + push);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, chrome);
}

// ---- chrome tendrils sweeping round the core ----
function tendril() {
  const pts = [];
  const turns = between(0.6, 1.4), r0 = between(1.6, 2.6), r1 = between(3.5, 6.5);
  const tilt = new THREE.Euler(between(0, Math.PI), between(0, Math.PI), between(0, Math.PI));
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, a = t * turns * Math.PI * 2, r = r0 + (r1 - r0) * t;
    pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.35, (t - 0.5) * between(1, 4)).applyEuler(tilt));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 160, 1, 12, false);
  // taper: radius shrinks toward both ends (tube built at radius 1, scale each ring)
  const pos = geo.attributes.position, center = new THREE.Vector3(), p = new THREE.Vector3();
  const rings = 161, perRing = 13, thick = between(0.12, 0.26);
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    curve.getPointAt(t, center);
    const k = thick * Math.pow(Math.sin(Math.PI * t), 0.7);
    for (let j = 0; j < perRing; j++) {
      const idx = r * perRing + j;
      p.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(k).add(center);
      pos.setXYZ(idx, p.x, p.y, p.z);
    }
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, chrome);
}

// ---- light beams: long additive planes from the core outward ----
function beamTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const g = c.getContext('2d');
  const lg = g.createLinearGradient(0, 0, 256, 0);
  lg.addColorStop(0, 'rgba(255,255,255,1)'); lg.addColorStop(0.35, 'rgba(200,255,210,0.5)'); lg.addColorStop(1, 'rgba(46,255,78,0)');
  g.fillStyle = lg; g.fillRect(0, 0, 256, 32);
  const vg = g.createLinearGradient(0, 0, 0, 32);
  vg.addColorStop(0, 'rgba(0,0,0,1)'); vg.addColorStop(0.5, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = vg; g.fillRect(0, 0, 256, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const beamMat = new THREE.MeshBasicMaterial({
  map: beamTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
});

const TENDRILS = 3, BEAMS = 4;
const sculpture = new THREE.Group();
const core = spikyCore();
sculpture.add(core);
for (let i = 0; i < TENDRILS; i++) sculpture.add(tendril());
const beams = new THREE.Group();
for (let i = 0; i < BEAMS; i++) {
  const len = between(8, 16), w = between(0.08, 0.35);
  // own material per beam: the flicker below sets opacity per beam (one shared material made them all equal)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), beamMat.clone());
  m.geometry.translate(len / 2, 0, 0); // start at the core
  m.rotation.set(between(-0.4, 0.4), between(-0.4, 0.4), between(0, Math.PI * 2));
  beams.add(m);
}
sculpture.add(beams);
scene.add(sculpture);
scene.add(new THREE.AmbientLight(0xffffff, 0.15));

// ---- glow ----
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const BLOOM_BASE = 0.35; // strength; radius 0.4, threshold 0.92: my picks (only the hottest highlights glow)
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM_BASE, 0.4, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  // keep the sculpture to the right on wide screens so the center column stays readable
  sculpture.position.x = w > 900 ? 2.2 : 0;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---- the entity is alive: a heartbeat, and scrolling agitates it (per Zan: life-form vitals on the monitor).
// The vitals are fiction, but each one is driven by what the entity visibly does, so the screen and the numbers agree:
//   heart rate  = the beat the core actually pulses at
//   aggression  = how agitated it is (scroll speed, decaying back to calm)
//   core temp   = rises with heart rate
// All ranges below are look values, my picks. ----
const BPM_CALM = 48, BPM_MAX = 140;             // slow resting beat, fast when hostile
const TEMP_CALM = 31.0, TEMP_MAX = 39.5;        // degrees C
const SCROLL_FOR_MAX = 2500;                    // px/s of scrolling that counts as full agitation
const CALM_DOWN = 0.35, RILE_UP = 4;            // per-second easing: slow to calm, quick to anger
let agitation = 0, beatPhase = 0, lastY = window.scrollY, scrollTurn = window.scrollY * 0.0015, spin = 0;
// scroll distance is summed per scroll event, not sampled per frame: at a low frame rate, back-and-forth
// scrolling between two frames would otherwise read as no movement at all
let scrollDist = 0;
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  scrollDist += Math.abs(y - lastY); lastY = y;
  scrollTurn = y * 0.0015;
}, { passive: true });

// lub-dub: two narrow pulses per beat, the second smaller (shape of a heartbeat, look value)
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));
const beatShape = f => gauss(f, 0.035) + 0.6 * gauss(f - 0.17, 0.035);

// ---- monitor wiring ----
const mon = {};
document.querySelectorAll('[data-mh]').forEach(el => { mon[el.dataset.mh] = el; });
const put = (k, v) => { if (mon[k] && mon[k].textContent !== v) mon[k].textContent = v; };
put('seed', '0x' + SEED.toString(16).toUpperCase());
put('spines', String(SPIKES)); put('limbs', String(TENDRILS));
const reticle = document.querySelector('.mh-monitor__reticle');
const monitor = document.querySelector('.mh-monitor');
const ecg = document.querySelector('.mh-monitor__ecg');
const ecgCtx = ecg ? ecg.getContext('2d') : null;
const ECG_N = 180; // samples across the trace
const ecgBuf = new Float32Array(ECG_N);
let ecgHead = 0, ecgAcc = 0;
const centre = new THREE.Vector3();
let lastUi = -1;

function stateName(a) { return a < 0.3 ? 'DORMANT' : a < 0.7 ? 'AGITATED' : 'HOSTILE'; }

function drawEcg() {
  if (!ecgCtx) return;
  const w = ecg.width, h = ecg.height;
  ecgCtx.clearRect(0, 0, w, h);
  ecgCtx.strokeStyle = '#2eff4e'; ecgCtx.lineWidth = 1.5; ecgCtx.beginPath();
  for (let i = 0; i < ECG_N; i++) {
    const v = ecgBuf[(ecgHead + i) % ECG_N];
    const x = i / (ECG_N - 1) * w, y = h * 0.7 - v * h * 0.6;
    i ? ecgCtx.lineTo(x, y) : ecgCtx.moveTo(x, y);
  }
  ecgCtx.stroke();
}

function vitals(t, dt) {
  // agitation follows scroll speed up quickly, falls back slowly
  const speed = dt > 0 ? scrollDist / dt : 0;
  scrollDist = 0;
  const target = Math.min(1, speed / SCROLL_FOR_MAX);
  const k = target > agitation ? RILE_UP : CALM_DOWN;
  agitation += (target - agitation) * (1 - Math.exp(-k * dt));

  const bpm = BPM_CALM + (BPM_MAX - BPM_CALM) * agitation;
  beatPhase += dt * bpm / 60;
  const pulse = beatShape(beatPhase % 1);

  // the body shows it: the core swells slightly on each beat, it turns faster when agitated.
  // SAFETY: per Zan, no brightness change on the beat (a pulsing glow flashed the whole screen and hurt
  // his eyes). Bloom stays constant; the beat is shape only, never light.
  core.scale.setScalar(1 + 0.04 * pulse);
  spin += dt * (0.06 + 0.5 * agitation);

  // ECG trace: one sample per 1/60 s regardless of frame rate
  ecgAcc += dt;
  while (ecgAcc >= 1 / 60) { ecgAcc -= 1 / 60; ecgBuf[ecgHead] = beatShape(beatPhase % 1); ecgHead = (ecgHead + 1) % ECG_N; }

  if (t - lastUi >= 0.1) { // text at 10 Hz: my pick, readable without churning the DOM every frame
    lastUi = t;
    put('status', stateName(agitation));
    put('contain', agitation < 0.3 ? 'stable' : agitation < 0.7 ? 'unsettled' : 'breach risk');
    put('bpm', Math.round(bpm) + ' bpm');
    put('temp', (TEMP_CALM + (TEMP_MAX - TEMP_CALM) * agitation).toFixed(1) + ' °C');
    put('aggr', Math.round(agitation * 100) + ' %');
    put('resp', (6 + 18 * agitation).toFixed(0) + ' /min');
    put('awake', t < 60 ? Math.floor(t) + ' s' : Math.floor(t / 60) + ' min');
    if (monitor) monitor.dataset.state = stateName(agitation).toLowerCase();
    drawEcg();
    track();
  }
}

function track() {
  if (!reticle || !monitor) return;
  // project the entity's centre to the screen and keep the reticle on it, inside the monitor
  sculpture.getWorldPosition(centre).project(camera);
  const x = (centre.x + 1) / 2 * window.innerWidth, y = (1 - centre.y) / 2 * window.innerHeight;
  const r = monitor.getBoundingClientRect();
  const inside = x > r.left && x < r.right && y > r.top && y < r.bottom;
  reticle.style.opacity = inside ? '1' : '0';
  reticle.style.transform = `translate(${(x - r.left).toFixed(0)}px, ${(y - r.top).toFixed(0)}px)`;
  put('lock', inside ? 'TRACKING' : 'SIGNAL LOST');
}

const clock = new THREE.Clock();
let prev = 0;
function frame() {
  const t = clock.getElapsedTime(), dt = Math.min(0.1, t - prev); // clamp: a background tab resumes calm, not frantic
  prev = t;
  vitals(t, dt);
  sculpture.rotation.y = spin + scrollTurn;
  sculpture.rotation.x = Math.sin(t * 0.05) * 0.25 + scrollTurn * 0.4;
  beams.children.forEach((b, i) => { b.material.opacity = 0.55 + 0.45 * Math.sin(t * 0.7 + i * 1.7); });
  composer.render();
  if (!reduced) requestAnimationFrame(frame);
}
// reduced motion: one still frame, resting vitals, reticle still follows the page scroll
if (reduced) window.addEventListener('scroll', () => { lastUi = -1; track(); }, { passive: true });
frame();
window.__mhBgReady = true; // for the headless check
