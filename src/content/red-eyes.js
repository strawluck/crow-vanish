// Your eyes light up red before the crows come. The glow is painted onto the
// camera picture itself, clipped to your real eyelids, so it follows your gaze
// and blinks when you do.
const LIDS = [
  [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
  [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249],
];
const IRIS = [468, 473]; // centre; the next four points sit on its rim

const layer = () => {
  const c = document.createElement('canvas');
  return [c, c.getContext('2d')];
};

export class RedEyes {
  constructor() {
    [this.canvas, this.ctx] = layer();
    this.eyes = null;
  }

  forget() {
    this.eyes = null;
  }

  /** Take in a new set of face landmarks, smoothed against jitter. */
  track(points, w, h) {
    if (!points || points.length < 478) return;
    const at = (i) => [points[i].x * w, points[i].y * h];
    const next = IRIS.map((c, e) => {
      const middle = at(c);
      const rim = [1, 2, 3, 4].map((k) => at(c + k));
      const radius = rim.reduce((sum, p) => sum + Math.hypot(p[0] - middle[0], p[1] - middle[1]), 0) / 4;
      return { flat: [...middle, radius, ...LIDS[e].flatMap(at)] };
    });
    this.eyes = next.map(({ flat }, e) => {
      const old = this.eyes?.[e];
      return old && Math.hypot(old[0] - flat[0], old[1] - flat[1]) < flat[2] * 4 ? flat.map((v, i) => old[i] + (v - old[i]) * 0.65) : flat;
    });
  }

  /**
   * The camera picture, dimmed, with glowing eyes.
   * @param {number} power 0…1 how lit the eyes are; a bit over 1 flares them
   * @param {number} dim   0…1 how dark the rest gets
   */
  paint(source, w, h, power, dim, t) {
    const { canvas, ctx } = this;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(source, 0, 0, w, h);
    if (dim > 0) {
      ctx.fillStyle = `rgba(8, 0, 4, ${dim})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (power > 0 && this.eyes) for (const eye of this.eyes) this.paintEye(eye, power, t);
    return canvas;
  }

  paintEye([x, y, r, ...lid], power, t) {
    const { ctx } = this;
    const lit = Math.min(1, power);
    const disc = (radius, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    };
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < lid.length; i += 2) ctx.lineTo(lid[i], lid[i + 1]);
    ctx.closePath();
    // How open the eye is, so the glow goes out when you blink.
    const ys = lid.filter((_, i) => i % 2);
    const open = Math.min(1, (Math.max(...ys) - Math.min(...ys)) / r);
    ctx.clip();
    ctx.globalAlpha = lit * 0.35;
    disc(r * 4, '#a30d10'); // bloodshot whites
    ctx.globalAlpha = lit;
    const iris = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.08);
    iris.addColorStop(0, '#ff5a3c');
    iris.addColorStop(0.65, '#e80f16');
    iris.addColorStop(0.86, '#8c0008');
    iris.addColorStop(1, '#180003');
    disc(r * 1.08, iris);
    disc(r * 0.24, '#120002');
    // Three comma marks circling the pupil, spinning up and then settling.
    ctx.fillStyle = '#120002';
    ctx.translate(x, y);
    ctx.rotate(5 * (1 - Math.exp(-2.4 * t)));
    for (let k = 0; k < 3; k++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.arc(r * 0.6, 0, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(r * 0.74, 0);
      ctx.quadraticCurveTo(r * 0.76, r * 0.3, r * 0.5, r * 0.42);
      ctx.quadraticCurveTo(r * 0.62, r * 0.22, r * 0.5, r * 0.08);
      ctx.fill();
    }
    ctx.restore();

    // Light spilling out past the lids.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = Math.min(1, power * 0.62) * open;
    const reach = r * (3.2 + 2.6 * Math.max(0, power - 0.8));
    const halo = ctx.createRadialGradient(x, y, r * 0.3, x, y, reach);
    halo.addColorStop(0, 'rgba(255, 40, 24, 1)');
    halo.addColorStop(0.35, 'rgba(220, 10, 16, 0.42)');
    halo.addColorStop(1, 'rgba(160, 0, 10, 0)');
    disc(reach, halo);
    ctx.restore();
  }
}
