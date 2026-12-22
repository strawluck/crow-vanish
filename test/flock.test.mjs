import test from 'node:test';
import assert from 'node:assert/strict';
import { Flock, LEAVE, RETURN, FLICKER, CROW_FLOATS, LENS } from '../src/content/flock.js';
import { crowMesh, STRIDE } from '../src/content/crow-model.js';

const w = 128;
const h = 72;
const aspect = w / h;
const cover = new Uint8ClampedArray(w * h);
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++)
    if (Math.hypot(x - 64, y - 24) < 11 || (y > 38 && Math.abs(x - 64) < 28)) cover[y * w + x] = 255;

let seed = 1;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const make = (mode, extra) => new Flock(mode, { cover, w, h, aspect, random, ...extra });

test('leaving closes in from the edges and from the top of the head', () => {
  const f = make('leave');
  assert.ok(f.momentFor(-0.75, -0.95) < f.momentFor(0, -0.4));
  assert.ok(f.momentFor(0, f.topY) < f.momentFor(...f.head), 'the crown goes before the face');
  let last = 0;
  for (let y = f.bottomY; y <= f.topY; y += 0.01) last = Math.max(last, f.momentFor(f.head[0], y));
  assert.ok(last < LEAVE.from + 1.25, `the face lingers until ${last}`);
});

test('returning rebuilds from the bottom up', () => {
  const f = make('return');
  assert.ok(f.momentFor(0, f.bottomY) < f.momentFor(0, f.topY));
});

for (const [mode, timing] of [['leave', LEAVE], ['return', RETURN]]) {
  test(`${mode}: sky is clean at both ends, busy in the middle, numbers stay sane`, () => {
    const f = make(mode, { size: 'large' });
    assert.equal(f.crowsAt(0) * (mode === 'leave' ? 1 : 0), 0);
    assert.equal(f.crowsAt(timing.total), 0);
    assert.equal(f.skyAt(0).amount, 0);
    assert.equal(f.skyAt(timing.total).amount, 0);
    let most = 0;
    for (let t = 0; t <= timing.total; t += 1 / 30) {
      const n = f.crowsAt(t);
      most = Math.max(most, n);
      f.feathersAt(t);
      for (let i = 0; i < n * CROW_FLOATS; i++) assert.ok(Number.isFinite(f.crowData[i]));
      for (let i = 0; i < n; i++) assert.ok(f.crowData[i * CROW_FLOATS + 2] < LENS - 0.5, 'crow inside the lens');
    }
    assert.ok(most > 50, `only ${most} crows in the air`);
  });
}

test('returning crows land exactly on the body', () => {
  const f = make('return');
  for (const c of f.crows) {
    const p = f.path(c, 0);
    assert.ok(Math.hypot(p[0] - c.x, p[1] - c.y, p[2]) < 1e-6);
  }
});

test('an empty frame makes no crows', () => {
  const f = make('leave', { cover: new Uint8ClampedArray(w * h) });
  assert.equal(f.empty, true);
  assert.equal(f.crows.length, 0);
});

test('the crow model is well formed and symmetric', () => {
  const m = crowMesh();
  assert.equal(m.length % (STRIDE * 3), 0);
  let min = 9;
  let max = -9;
  for (let i = 0; i < m.length; i += STRIDE) {
    for (let k = 0; k < STRIDE; k++) assert.ok(Number.isFinite(m[i + k]));
    min = Math.min(min, m[i]);
    max = Math.max(max, m[i]);
  }
  assert.ok(Math.abs(min + max) < 1e-6);
  assert.ok(max > 0.95 && max < 1.35);
  console.log(`crow: ${m.length / STRIDE / 3} triangles`);
});

test('eyes light up before anything else, and are normal again after returning', () => {
  const f = make('leave');
  assert.ok(f.eyesAt(0.5).power >= 1);
  assert.equal(f.skyAt(0.5).amount, 0);
  assert.equal(f.crowsAt(1.4), 0);
  assert.equal(make('return').eyesAt(RETURN.total).power, 0);
});

test('red never flashes more than three times in any second', () => {
  for (const mode of ['leave', 'return']) {
    const f = make(mode);
    const starts = [];
    let was = false;
    for (let t = 0; t < f.timing.total; t += 0.005) {
      const on = f.skyAt(t).amount > 0.05;
      if (on && !was) starts.push(t);
      was = on;
    }
    assert.equal(starts.length, mode === 'leave' ? FLICKER.length + 1 : 1);
    for (const s of starts) assert.ok(starts.filter((x) => x >= s && x < s + 1).length <= 3);
  }
});
