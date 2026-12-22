// Choreography: where every crow and loose feather is at time t.
//
// World space: the person stands on the plane z = 0, which exactly fills the
// frame (y from -1 to 1, x from -aspect to aspect). +z comes toward the lens,
// which sits at z = LENS.
//
//   leave   Your eyes light up, the room flickers red, then it holds.
//           You unravel from the edges in and from the top of the
//           head down. Each piece becomes a
//           crow that joins one big whirl climbing around where you stood.
//   return  A different flight, not a rewind: crows spiral in from outside
//           the frame, fold up, and land where they rebuild you, feet first.
export const LENS = 3;
export const LEAVE = Object.freeze({ from: 1.65, to: 3.1, total: 5.2 });
// Glimpses of the red sky before it takes over: [start, length, strength].
// With the final surge that makes three, spread over a second. Keep it at
// three or fewer per second: faster red flashing can trigger seizures.
export const FLICKER = Object.freeze([[0.62, 0.1, 0.8], [0.9, 0.07, 0.62]]);
const SURGE = 1.2;
export const RETURN = Object.freeze({ from: 1.25, to: 2.55, total: 4.1 });
export const CROWN = Object.freeze({ start: 0.2, speed: 1.8 }); // when the top of the head joins in
export const CROW_FLOATS = 16; // position, scale | forward, flap | up, bend | unfold, glow, 0, 0
export const FEATHER_FLOATS = 8; // position, size | three angles, opacity
const FLOCK = { small: 45, medium: 75, large: 110 };

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const between = (rnd, a, b) => a + (b - a) * rnd();

export class Flock {
  /**
   * @param {'leave'|'return'} mode
   * @param {{cover:Uint8ClampedArray, w:number, h:number, aspect:number, size?:string, random?:()=>number}} o
   */
  constructor(mode, { cover, w, h, aspect, size = 'medium', random = Math.random }) {
    this.mode = mode;
    this.aspect = aspect;
    this.timing = mode === 'leave' ? LEAVE : RETURN;
    const body = [];
    let top = h;
    let bottom = 0;
    for (let i = 0; i < w * h; i++) {
      if (cover[i] <= 128) continue;
      const y = (i / w) | 0;
      body.push(i);
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
    const world = (i) => [
      (((i % w) + 0.5) / w - 0.5) * 2 * aspect,
      (0.5 - (((i / w) | 0) + 0.5) / h) * 2,
    ];
    // Head anchor: middle of the top slice of the silhouette.
    let headX = 0;
    let headN = 0;
    for (const i of body) {
      if (((i / w) | 0) - top < (bottom - top) * 0.2) {
        headX += world(i)[0];
        headN++;
      }
    }
    this.empty = body.length < w * h * 0.01;
    this.topY = (0.5 - top / h) * 2;
    this.bottomY = (0.5 - (bottom + 1) / h) * 2;
    this.head = [headN ? headX / headN : 0, this.topY - (this.topY - this.bottomY) * 0.17];
    this.reach = 0.3;
    for (const i of body) {
      const [x, y] = world(i);
      this.reach = Math.max(this.reach, Math.hypot(x - this.head[0], y - this.head[1]));
    }

    // Best-candidate sampling spreads the crows evenly over the body.
    const count = this.empty ? 0 : FLOCK[size] ?? FLOCK.medium;
    const homes = [];
    for (let n = 0; n < count; n++) {
      let best = null;
      let bestGap = -1;
      for (let c = 0; c < 6; c++) {
        const p = world(body[Math.floor(random() * body.length)]);
        let gap = Infinity;
        for (const q of homes) gap = Math.min(gap, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2);
        if (gap > bestGap) [best, bestGap] = [p, gap];
      }
      homes.push(best);
    }
    this.crows = homes.map(([x, y]) => ({
      x,
      y,
      at: this.momentFor(x, y) + between(random, -0.08, 0.08),
      life: between(random, 1.5, 2.1),
      scale: between(random, 0.17, 0.33),
      angle: (x >= this.head[0] ? 0 : Math.PI) + between(random, -0.7, 0.7),
      spread: mode === 'leave' ? between(random, 0.45, 1.05) : between(random, 1.25, 2.1),
      turn: between(random, 0.8, 1.35),
      climb: mode === 'leave' ? between(random, 0.1, 0.55) : between(random, -0.25, 0.75),
      beat: between(random, 3.4, 5),
      phase: random() * Math.PI * 2,
    }));
    // Returning crows all enter during the shot, from outside the frame.
    if (mode === 'return') for (const c of this.crows) c.life = Math.min(c.life, c.at - 0.02 - random() * 0.15);

    this.feathers = [];
    for (let n = 0; n < count * 1.3; n++) {
      const [x, y] = homes[Math.floor(random() * homes.length)];
      const out = Math.sign(x - this.head[0]) || 1;
      this.feathers.push({
        x,
        y,
        at: mode === 'leave' ? this.momentFor(x, y) + random() * 0.4 : RETURN.to - 0.25 + random() * 0.35,
        vx: out * between(random, 0.1, 1) + between(random, -0.3, 0.3),
        vy: between(random, 0.1, 1.1),
        z: between(random, -0.5, 0.9),
        size: between(random, 0.045, 0.12),
        fall: between(random, 0.35, 0.6),
        sway: between(random, 2, 4),
        spin: between(random, -3, 3),
        phase: random() * Math.PI * 2,
      });
    }
    this.crowData = new Float32Array((count + 1) * CROW_FLOATS);
    this.featherData = new Float32Array(Math.max(1, this.feathers.length) * FEATHER_FLOATS);
  }

  /** When the body at world (x, y) lets go, or is put back. Mirrored in GLSL. */
  momentFor(x, y) {
    const { from, to } = this.timing;
    const tall = Math.max(0.2, this.topY - this.bottomY);
    let k = clamp((y - this.bottomY) / tall);
    if (this.mode === 'leave') {
      // Two fronts: inward from the edges, and down from the top of the head.
      const inward = 1 - clamp(Math.hypot(x - this.head[0], y - this.head[1]) / this.reach);
      const crown = CROWN.start + (CROWN.speed * Math.max(0, this.topY - y)) / tall;
      k = Math.min(inward, crown);
    }
    return from + (to - from) * k;
  }

  /** Position of crow c, `s` seconds away from its home on the body. */
  path(c, s) {
    const leaving = this.mode === 'leave';
    const radius = Math.abs(c.x - this.head[0]) + (leaving ? 0.12 * smooth(0, 0.3, s) : 0) + c.spread * Math.pow(s, leaving ? 1.7 : 1.5);
    const theta = c.angle * smooth(0, 0.35, s) + (c.x >= this.head[0] ? 0 : Math.PI) * (1 - smooth(0, 0.35, s));
    const a = theta + (leaving ? 1 : -1) * (c.turn * s + 0.25 * s * s);
    return [
      this.head[0] + Math.cos(a) * radius,
      c.y + c.climb * s + (leaving ? 0.36 : 0.12) * s * s,
      Math.min(2.35, Math.sin(a) * radius * 0.85 + 0.08 * s),
    ];
  }

  /** The one that sweeps past the lens and hides your last moment. */
  wipe(t) {
    const u = (t - (this.mode === 'leave' ? 2.42 : 2.12)) / 0.6;
    if (u <= 0 || u >= 1) return null;
    const flip = this.mode === 'leave' ? 1 : -1;
    const at = (v) => [flip * (-1.7 + 3.4 * v), -0.35 + 0.75 * v + this.head[1] * 0.25, 1.75 - 0.5 * (v - 0.5) ** 2];
    return { p: at(u), q: at(u + 0.02) };
  }

  /** Fill crowData for time t. Returns how many crows are in the air. */
  crowsAt(t) {
    const leaving = this.mode === 'leave';
    const found = [];
    for (const c of this.crows) {
      const s = leaving ? t - c.at : c.at - t;
      if (s <= 0 || s >= c.life) continue;
      const p = this.path(c, s);
      const step = 0.02;
      const q = this.path(c, Math.max(0, s + (leaving ? step : -step)));
      const r = this.path(c, s + (leaving ? 2 * step : step));
      const open = smooth(0, 0.34, s);
      const curve = leaving ? r[0] - 2 * q[0] + p[0] : 0;
      found.push({
        p,
        q,
        bank: clamp(curve * 900, -0.9, 0.9),
        scale: c.scale * (0.45 + 0.55 * open) * (1 - smooth(c.life - 0.18, c.life, s)),
        open,
        wing: t * c.beat * Math.PI * 2 + c.phase,
        glow: c.scale > 0.29 ? 1 : 0.35,
      });
    }
    const w = this.wipe(t);
    if (w) found.push({ ...w, bank: 0.35, scale: 0.85, open: 1, wing: t * 14 + 1, glow: 1 });
    found.sort((a, b) => a.p[2] - b.p[2]); // far to near

    const d = this.crowData;
    this.behind = 0;
    found.forEach((c, i) => {
      if (c.p[2] < 0) this.behind++;
      let f = [c.q[0] - c.p[0], c.q[1] - c.p[1], c.q[2] - c.p[2]];
      const len = Math.hypot(...f);
      f = len > 1e-6 ? f.map((v) => v / len) : [0, 1, 0];
      // Up: as vertical as the flight allows, tipped toward us a little so
      // the spread wings read clearly, then banked into the turn.
      let up = [Math.sin(c.bank), 1, 0.55];
      const dot = up[0] * f[0] + up[1] * f[1] + up[2] * f[2];
      up = up.map((v, k) => v - f[k] * dot);
      const ul = Math.hypot(...up) || 1;
      const o = i * CROW_FLOATS;
      d.set([...c.p, c.scale, ...f, 0.12 + 0.72 * Math.sin(c.wing), ...up.map((v) => v / ul), 0.95 * Math.sin(c.wing - 1.1) - 0.12, c.open, c.glow, 0, 0], o);
    });
    return found.length;
  }

  feathersAt(t) {
    const d = this.featherData;
    let n = 0;
    for (const f of this.feathers) {
      const s = t - f.at;
      if (s <= 0) continue;
      const drag = (1 - Math.exp(-2.6 * s)) / 2.6; // quick puff, then hang time
      const y = f.y + f.vy * drag - f.fall * Math.max(0, s - 0.15) * (0.4 + 0.6 * smooth(0, 1, s));
      const fade = smooth(0, 0.08, s) * (1 - smooth(this.timing.total - 0.7, this.timing.total - 0.05, t));
      if (y < -1.4 || fade <= 0) continue;
      const wave = Math.sin(s * f.sway + f.phase);
      d.set(
        [f.x + f.vx * drag + wave * 0.09, y, f.z * Math.min(1, s * 1.5), f.size, f.phase + f.spin * s, wave * 0.9, f.phase * 2 + s * f.sway * 0.7, fade],
        n * FEATHER_FLOATS
      );
      n++;
    }
    return n;
  }

  /** How strongly the red sky shows, and how far it has spread. */
  skyAt(t) {
    if (this.mode === 'return') return { amount: smooth(0.7, 1.0, t) * (1 - smooth(2.7, 3.5, t)), spread: smooth(0.75, 1.9, t) * 3.4 };
    const glimpse = FLICKER.find(([at, length]) => t >= at && t < at + length);
    if (glimpse) return { amount: glimpse[2], spread: 4 };
    return { amount: smooth(SURGE, SURGE + 0.1, t) * (1 - smooth(3.1, 4.0, t)), spread: smooth(SURGE, SURGE + 0.6, t) * 3.4 };
  }

  /** How brightly your eyes burn, and how dark the room gets around them. */
  eyesAt(t) {
    if (this.mode === 'return') return { power: 1 - smooth(3.0, 3.9, t), dim: 0 };
    const flare = FLICKER.some(([at, length]) => t >= at && t < at + length + 0.08) ? 0.5 : 0;
    return { power: smooth(0.05, 0.45, t) + flare, dim: 0.42 * smooth(0, 0.5, t) * (1 - smooth(SURGE, SURGE + 0.4, t)) };
  }
}
