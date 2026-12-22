// Developer page: draws the effect over a made-up person and room, with no
// camera. window.show(mode, times) lays out stills; window.crow() shows the model;
// window.live() runs the whole VanishingAct on a fake camera and real models.
import { Flock, CROW_FLOATS } from '../../src/content/flock.js';
import { Stage } from '../../src/content/stage.js';
import { RedEyes } from '../../src/content/red-eyes.js';

const W = 1280;
const H = 720;
const canvas = (w = W, h = H) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const out = document.getElementById('out');

function room(ctx) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#d9cfc0');
  g.addColorStop(1, '#a89a88');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#5d4a3a';
  ctx.fillRect(60, 180, 260, 540);
  ['#b5533c', '#3c6e8f', '#d3a942', '#4f7d55', '#8a4a78'].forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(80 + i * 44, 220, 36, 130);
    ctx.fillRect(80 + i * 44, 420, 36, 120);
  });
  ctx.fillStyle = '#eef4f8';
  ctx.fillRect(930, 90, 270, 300);
}

function person(ctx, dx = 0) {
  ctx.save();
  ctx.translate(dx, 0);
  ctx.fillStyle = '#35507a';
  ctx.beginPath();
  ctx.moveTo(330, 720);
  ctx.bezierCurveTo(350, 520, 470, 470, 570, 450);
  ctx.lineTo(710, 450);
  ctx.bezierCurveTo(810, 470, 930, 520, 950, 720);
  ctx.fill();
  ctx.fillStyle = '#c98f6e';
  ctx.fillRect(590, 380, 100, 95);
  ctx.beginPath();
  ctx.ellipse(640, 280, 98, 128, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#2a1d18';
  ctx.beginPath();
  ctx.ellipse(640, 205, 108, 78, 0, Math.PI, 0);
  ctx.fill();
  for (const x of [602, 678]) {
    ctx.beginPath();
    ctx.ellipse(x, 280, 9, 7, 0, 0, 7);
    ctx.fill();
  }
  ctx.fillRect(610, 345, 60, 6);
  ctx.restore();
}

const plate = canvas();
room(plate.getContext('2d'));
const live = canvas();
room(live.getContext('2d'));
person(live.getContext('2d'));
const cw = 256;
const ch = 144;
const small = canvas(cw, ch);
const sctx = small.getContext('2d');
sctx.scale(cw / W, ch / H);
person(sctx);
const alpha = sctx.getImageData(0, 0, cw, ch).data;
const cover = new Uint8ClampedArray(cw * ch).map((_, i) => alpha[i * 4 + 3]);

// Landmarks for the drawn face: only the eyes matter here.
const LID = [[33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7], [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249]];
const face = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.4 }));
[[602, 468], [678, 473]].forEach(([x, iris], e) => {
  const put = (i, px, py) => (face[i] = { x: px / W, y: py / H });
  LID[e].forEach((id, k) => put(id, x + Math.cos((k / 16) * 6.283) * 21, 280 - Math.sin((k / 16) * 6.283) * 10));
  put(iris, x, 280);
  [[9, 0], [0, -9], [-9, 0], [0, 9]].forEach(([dx, dy], k) => put(iris + 1 + k, x + dx, 280 + dy));
});
const eyes = new RedEyes();
eyes.track(face, W, H);

let stage;
const flocks = {};
function frame(mode, t) {
  stage ??= new Stage();
  let seed = 5;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  flocks[mode] ??= new Flock(mode, { cover, w: cw, h: ch, aspect: W / H, random });
  const { power, dim } = flocks[mode].eyesAt(t);
  const room = canvas();
  const r = room.getContext('2d');
  r.drawImage(plate, 0, 0);
  r.fillStyle = `rgba(8, 0, 4, ${dim})`;
  r.fillRect(0, 0, W, H);
  return stage.draw({ live: eyes.paint(live, W, H, power, dim, t), room, cover, coverW: cw, coverH: ch, width: W, height: H, flock: flocks[mode], t, shift: [0, 0], redSky: true });
}

window.show = (mode, times, cols = 3) => {
  const w = 640;
  const h = 360;
  const sheet = canvas(w * cols, h * Math.ceil(times.length / cols));
  const ctx = sheet.getContext('2d');
  times.forEach((t, i) => {
    const [x, y] = [(i % cols) * w, Math.floor(i / cols) * h];
    ctx.drawImage(frame(mode, t), x, y, w, h);
    ctx.fillStyle = '#fff';
    ctx.font = '20px sans-serif';
    ctx.fillText(`${mode} ${t}`, x + 8, y + 24);
  });
  out.replaceChildren(sheet);
};

/** The model from several sides, large. */
window.crow = () => {
  stage ??= new Stage();
  const views = [
    [[0, 0, 1], [0, 1, 0], 0.3], [[1, 0, 0.25], [0, 1, 0], 0.5], [[0, 1, 0], [0, 0, 1], 0.1],
    [[0.6, 0.35, 0.7], [0, 1, 0], 0.7], [[-0.7, 0.3, 0.3], [0, 1, 0.6], -0.6], [[0, 1, 0.1], [0, 0, -1], 0.2],
  ];
  const data = new Float32Array(views.length * CROW_FLOATS);
  views.forEach(([f, u, flap], i) => {
    const fl = Math.hypot(...f);
    f = f.map((v) => v / fl);
    const dot = f[0] * u[0] + f[1] * u[1] + f[2] * u[2];
    u = u.map((v, k) => v - f[k] * dot);
    const ul = Math.hypot(...u);
    data.set([((i % 3) - 1) * 1.15, i < 3 ? 0.5 : -0.5, 0, 0.5, ...f, flap, ...u.map((v) => v / ul), -flap * 0.7, 1, 1, 0, 0], i * CROW_FLOATS);
  });
  const fake = {
    mode: 'leave', head: [0, 9], reach: 1, bottomY: -1, topY: 1, timing: { from: -9, to: -9 }, crowData: data, behind: 0,
    featherData: new Float32Array(8), skyAt: () => ({ amount: 0, spread: 0 }), crowsAt: () => views.length, feathersAt: () => 0,
  };
  const c = canvas();
  c.getContext('2d').drawImage(stage.draw({ live, room: plate, cover: new Uint8ClampedArray(cw * ch), coverW: cw, coverH: ch, width: W, height: H, flock: fake, t: 0, shift: [0, 0], redSky: false }), 0, 0);
  out.replaceChildren(c);
};

/** Average milliseconds per frame, including waiting for the GPU. */
window.speed = (mode = 'leave') => {
  const px = new Uint8Array(4);
  frame(mode, 1);
  const start = performance.now();
  let n = 0;
  for (let t = 0; t < 4; t += 0.1, n++) {
    frame(mode, t);
    stage.gl.readPixels(0, 0, 1, 1, stage.gl.RGBA, stage.gl.UNSIGNED_BYTE, px);
  }
  return +((performance.now() - start) / n).toFixed(2);
};

/** Whole pipeline on a fake camera. `real` uses the actual AI models. */
window.live = async ({ real = false } = {}) => {
  const store = {};
  const area = { get: async (k) => (typeof k === 'string' ? { [k]: store[k] } : { ...k }), set: async (o) => Object.assign(store, o), remove: async (k) => delete store[k] };
  const stub = {
    runtime: { getURL: (p) => new URL(`../../extension/${p}`, location.href).href, sendMessage: async () => ({ ok: false, error: 'no inpainter here' }) },
    storage: { local: area, sync: area, onChanged: { addListener() {} } },
  };
  if (!globalThis.chrome?.runtime?.getURL) globalThis.chrome = Object.assign(globalThis.chrome ?? {}, stub);
  const { VanishingAct } = await import('../../src/content/vanishing-act.js');
  const { CrowSound } = await import('../../src/content/crow-sound.js');
  const { PREF_DEFAULTS } = await import('../../src/shared/prefs.js');
  const cam = canvas();
  const ctx = cam.getContext('2d');
  const world = { visible: true, seal: false, x: 0 };
  const draw = () => {
    room(ctx);
    if (world.visible) person(ctx, world.x);
  };
  draw();
  const timer = setInterval(draw, 33);
  const track = cam.captureStream(30).getVideoTracks()[0];
  const p = Array.from({ length: 21 }, () => ({ x: 0.7, y: 0.8 }));
  [[5, 0.69, 1], [9, 0.705, 1], [13, 0.72, 0], [17, 0.735, 0]].forEach(([b, x, up]) =>
    (up ? [0.6, 0.52, 0.46, 0.4] : [0.61, 0.56, 0.62, 0.67]).forEach((y, i) => (p[b + i] = { x, y })));
  const mocks = async () => ({
    hands: { detectForVideo: () => ({ landmarks: world.seal ? [p] : [] }) },
    faces: { detectForVideo: () => ({ faceLandmarks: world.visible ? [face] : [] }) },
    people: {
      segmentForVideo: (_f, _t, cb) =>
        cb({ confidenceMasks: [{ width: cw, height: ch, getAsFloat32Array: () => Float32Array.from(cover, (v) => (world.visible ? v / 255 : 0)) }] }),
    },
  });
  const view = canvas();
  out.replaceChildren(view);
  const log = [];
  const mic = { mute: () => log.push('mute'), unmute: () => log.push('unmute') };
  const sound = new CrowSound();
  const act = new VanishingAct({ track, output: view, prefs: { ...PREF_DEFAULTS }, mic, sound, ...(real ? {} : { models: mocks }) });
  const inner = act.setState.bind(act);
  act.setState = (s) => (log.push(s), inner(s));
  return (window.rig = { act, world, log, sound, view, stop: () => (clearInterval(timer), track.stop()) });
};
/** One big still, cropped to the face. */
window.closeup = (mode, times) => {
  const sheet = canvas(420 * times.length, 420);
  times.forEach((t, i) => sheet.getContext('2d').drawImage(frame(mode, t), 535, 175, 210, 210, i * 420, 0, 420, 420));
  out.replaceChildren(sheet);
};
window.ready = true;
