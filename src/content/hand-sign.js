// The trigger: a one-handed ninja seal. Index and middle fingers straight up
// and pressed together, ring finger and pinky folded, held for a moment.
//
// A peace sign doesn't count (the fingers are apart), nor does an open hand
// (nothing is folded). After it fires, the hand has to relax before the sign
// can fire again, so holding it never makes you flicker in and out.
const WRIST = 0;
const PALM = 9; // base of the middle finger
const RELAX_MS = 350;
const GRACE_MS = 140; // a blurry frame or two doesn't restart the hold

/** @returns {boolean} whether one hand's 21 landmarks form the seal */
export function isSeal(points, aspect) {
  if (points?.length !== 21) return false;
  const p = points.map((q) => [q.x * aspect, q.y]);
  const far = (a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
  const size = far(WRIST, PALM);
  if (size < 0.03) return false; // too small to judge
  const straight = (tip, knuckle, base) => far(tip, WRIST) > far(knuckle, WRIST) * 1.08 && far(tip, base) > size * 0.62;
  const folded = (tip, knuckle) => far(tip, WRIST) < far(knuckle, WRIST) * 1.02;
  const upright = (p[WRIST][1] - (p[8][1] + p[12][1]) / 2) / size > 1.25;
  return (
    upright &&
    straight(8, 6, 5) &&
    straight(12, 10, 9) &&
    folded(16, 14) &&
    folded(20, 18) &&
    far(8, 12) < size * 0.34
  );
}

export class HandSign {
  constructor(holdMs = 500) {
    this.holdMs = holdMs;
    this.since = null;
    this.lastSeen = -Infinity;
    this.armed = true;
    this.handAt = -Infinity;
  }

  /** @returns {boolean} true once, when the seal has been held long enough */
  update(hands, now, aspect) {
    if (hands.length) this.handAt = now;
    if (hands.some((h) => isSeal(h, aspect))) {
      this.lastSeen = now;
      this.since ??= now;
      if (this.armed && now - this.since >= this.holdMs) {
        this.armed = false;
        return true;
      }
      return false;
    }
    if (now - this.lastSeen > GRACE_MS) this.since = null;
    if (now - this.lastSeen > RELAX_MS) this.armed = true;
    return false;
  }
}
