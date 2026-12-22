import test from 'node:test';
import assert from 'node:assert/strict';
import { HandSign, isSeal } from '../src/content/hand-sign.js';

// An upright hand, wrist at the bottom. Units are frame heights, square frame.
function hand({ gap = 0.02, folded = true, indexUp = true } = {}) {
  const p = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8 }));
  const finger = (base, x, up, tipX = x) => {
    const ys = up ? [0.6, 0.52, 0.46, 0.4] : [0.61, 0.56, 0.62, 0.67];
    ys.forEach((y, i) => (p[base + i] = { x: x + ((tipX - x) * i) / 3, y }));
  };
  finger(5, 0.47, indexUp, 0.5 - gap / 2);
  finger(9, 0.51, true, 0.5 + gap / 2);
  finger(13, 0.54, !folded);
  finger(17, 0.57, !folded);
  return p;
}

test('recognises the seal and rejects look-alikes', () => {
  assert.equal(isSeal(hand(), 1), true);
  assert.equal(isSeal(hand({ gap: 0.14 }), 1), false, 'peace sign');
  assert.equal(isSeal(hand({ folded: false }), 1), false, 'open hand');
  assert.equal(isSeal(hand({ indexUp: false }), 1), false, 'one finger');
  assert.equal(isSeal(hand().map((q) => ({ x: q.x, y: 1.2 - q.y })), 1), false, 'upside down');
  assert.equal(isSeal([], 1), false);
});

test('works in a widescreen frame', () => {
  const aspect = 16 / 9;
  assert.equal(isSeal(hand().map((q) => ({ x: q.x / aspect, y: q.y })), aspect), true);
});

test('fires once per hold, survives a blurry frame, re-arms after relaxing', () => {
  const sign = new HandSign(500);
  const fired = [];
  for (let t = 0; t <= 4000; t += 33) {
    const up = (t < 2000 && !(t > 200 && t < 260)) || t > 2600;
    if (sign.update(up ? [hand()] : [], t, 1)) fired.push(t);
  }
  assert.equal(fired.length, 2);
  assert.ok(fired[0] >= 500 && fired[0] < 560);
  assert.ok(fired[1] > 3100 && fired[1] < 3200);
});

test('a quick flash of the sign does nothing', () => {
  const sign = new HandSign(500);
  for (let t = 0; t < 2000; t += 33) assert.equal(sign.update(t < 300 ? [hand()] : [], t, 1), false);
});
