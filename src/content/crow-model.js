// The crow: a small 3D model built from scratch in code, in a flat, inked
// anime style. Every feather is its own blade of geometry.
//
// Model space: +Z beak, +Y up, wings along X. Half a wingspan is about 1 unit.
// Each vertex: position(3) normal(3) part(1) across(1)
//   part    0 body, 1 beak, 2 wing, 3 tail, 4 eye
//   across  -1…1 over the width of a feather, used to ink its edges
export const STRIDE = 8;
export const SHOULDER_X = 0.07;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((c) => c / l);
};
const mix = (a, b, t) => a + (b - a) * t;

class Sculptor {
  constructor() {
    this.out = [];
  }

  tri(a, b, c, part, across = [0, 0, 0], normals = null) {
    const flat = normals ? null : unit(cross(sub(b, a), sub(c, a)));
    [a, b, c].forEach((p, i) => this.out.push(...p, ...(normals ? normals[i] : flat), part, across[i]));
  }

  /** Skin a tube through elliptical rings: { at:[x,y,z], rx, ry } facing `axis`. */
  tube(rings, part, sides, axis = 'z') {
    const point = (ring, k) => {
      const a = (k / sides) * Math.PI * 2;
      const u = Math.cos(a) * ring.rx;
      const v = Math.sin(a) * ring.ry;
      const [x, y, z] = ring.at;
      return axis === 'z' ? [x + u, y + v, z] : [x, y + v, z + u];
    };
    const normal = (ring, k) => {
      const a = (k / sides) * Math.PI * 2;
      const u = Math.cos(a) / Math.max(ring.rx, 1e-3);
      const v = Math.sin(a) / Math.max(ring.ry, 1e-3);
      return unit(axis === 'z' ? [u, v, 0] : [0, v, u]);
    };
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < sides; k++) {
        const [r, s] = [rings[i], rings[i + 1]];
        const [a, b, c, d] = [point(r, k), point(r, k + 1), point(s, k + 1), point(s, k)];
        const [na, nb, nc, nd] = [normal(r, k), normal(r, k + 1), normal(s, k + 1), normal(s, k)];
        this.tri(a, b, c, part, undefined, [na, nb, nc]);
        this.tri(a, c, d, part, undefined, [na, nc, nd]);
      }
    }
  }

  /** One feather: a long blade with a raised quill and a cut, pointed tip. */
  feather(root, dir, length, width, part, { lift = 0.012, droop = 0, lean = 1 } = {}) {
    const d = unit(dir);
    const side = unit(cross([0, 1, 0], d));
    const at = (t, w, up) => [
      root[0] + d[0] * length * t + side[0] * width * w,
      root[1] + d[1] * length * t + up - droop * t * t,
      root[2] + d[2] * length * t + side[2] * width * w,
    ];
    const outline = [
      [0, 0.32],
      [0.35, 0.5],
      [0.72, 0.46],
      [0.9, 0.26],
    ];
    for (let i = 0; i + 1 < outline.length; i++) {
      const [t0, w0] = outline[i];
      const [t1, w1] = outline[i + 1];
      for (const s of [-1, 1]) {
        const [q0, q1] = [at(t0, 0, lift), at(t1, 0, lift)];
        const [e0, e1] = [at(t0, w0 * s, 0), at(t1, w1 * s, 0)];
        this.tri(q0, e0, e1, part, [0, s, s]);
        this.tri(q0, e1, q1, part, [0, s, 0]);
      }
    }
    const [t, w] = outline.at(-1);
    for (const s of [-1, 1]) this.tri(at(t, 0, lift), at(t, w * s, 0), at(1, 0.08 * lean, 0), part, [0, s, s]);
  }
}

function addWing(s, side) {
  const X = (x) => side * x;
  // Arm: a tapering muscle along the leading edge gives the wing real volume.
  const bones = [
    [0.03, 0.0, 0.1, 0.13, 0.05],
    [0.18, 0.015, 0.15, 0.1, 0.042],
    [0.36, 0.02, 0.19, 0.075, 0.034],
    [0.54, 0.014, 0.17, 0.055, 0.025],
    [0.68, 0.0, 0.11, 0.03, 0.014],
  ];
  s.tube(bones.map(([x, y, z, rx, ry]) => ({ at: [X(x), y, z], rx, ry })), 2, 6, 'x');

  // Coverts: short overlapping feathers that hide where the long ones start.
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    s.feather([X(mix(0.07, 0.56, t)), 0.022, mix(0.08, 0.14, t)], [X(0.12 + 0.3 * t), 0, -1], 0.21, 0.15, 2, { lift: 0.016, lean: side });
  }
  // Secondaries: the broad back edge of the wing.
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    s.feather(
      [X(mix(0.06, 0.5, t)), 0.004 - i * 0.0012, mix(0.05, 0.11, t)],
      [X(0.05 + 0.3 * t), 0, -1],
      mix(0.36, 0.45, t) + (i % 2) * 0.025,
      0.125,
      2,
      { lean: side }
    );
  }
  // Primaries: long separated "fingers" fanned around the wing tip.
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const angle = mix(-1.02, 0.12, Math.pow(t, 0.85));
    const length = [0.45, 0.49, 0.53, 0.55, 0.53, 0.47, 0.37][i];
    s.feather(
      [X(mix(0.52, 0.66, t)), -0.004 - i * 0.0016, mix(0.09, 0.13, t)],
      [X(Math.cos(angle)), 0, Math.sin(angle)],
      length,
      mix(0.105, 0.07, t),
      2,
      { droop: -0.02, lean: side }
    );
  }
}

let cached = null;

/** @returns {Float32Array} triangle soup, STRIDE floats per vertex */
export function crowMesh() {
  if (cached) return cached;
  const s = new Sculptor();

  // Body, neck and head in one skin. [z, y, half width, half height]
  const spine = [
    [-0.4, 0.015, 0.012, 0.01],
    [-0.3, 0.008, 0.055, 0.04],
    [-0.14, -0.012, 0.098, 0.085],
    [0.04, -0.02, 0.122, 0.112],
    [0.18, -0.004, 0.106, 0.1],
    [0.28, 0.022, 0.078, 0.078],
    [0.36, 0.04, 0.076, 0.073],
    [0.43, 0.04, 0.062, 0.058],
    [0.475, 0.032, 0.036, 0.036],
  ];
  s.tube(spine.map(([z, y, rx, ry]) => ({ at: [0, y, z], rx, ry })), 0, 9);
  // Heavy, slightly hooked beak.
  const beak = [
    [0.462, 0.034, 0.03, 0.034],
    [0.53, 0.03, 0.021, 0.027],
    [0.6, 0.016, 0.011, 0.014],
    [0.63, 0.002, 0.001, 0.001],
  ];
  s.tube(beak.map(([z, y, rx, ry]) => ({ at: [0, y, z], rx, ry })), 1, 6);
  // Shaggy throat hackles.
  for (const x of [-0.035, 0, 0.035]) s.feather([x, -0.045, 0.34], [x, -0.5, -1], 0.17, 0.05, 0);
  // Eyes.
  for (const side of [-1, 1]) {
    s.tube([
      { at: [side * 0.052, 0.058, 0.41], rx: 0.017, ry: 0.017 },
      { at: [side * 0.073, 0.06, 0.413], rx: 0.001, ry: 0.001 },
    ], 4, 6, 'x');
  }
  // Wedge tail: the middle feathers are longest.
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.17;
    s.feather([i * 0.013, 0.006 - Math.abs(i) * 0.003, -0.3], [Math.sin(a), 0, -Math.cos(a)], 0.45 - Math.abs(i) * 0.035, 0.105, 3, { lean: Math.sign(i) });
  }
  addWing(s, 1);
  addWing(s, -1);
  cached = new Float32Array(s.out);
  return cached;
}

/** A single loose feather, lying along Z, about 1 unit long. */
export function featherMesh() {
  const s = new Sculptor();
  s.feather([0, 0, 0.5], [0, 0, -1], 1, 0.26, 3, { lift: 0.03, droop: 0.1 });
  return new Float32Array(s.out);
}
