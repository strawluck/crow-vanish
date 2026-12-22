// One live camera going through Crow Vanish.
//
//   present → leaving → gone → returning → present
//
// Every frame: read the camera, look for the hand sign, cut out the person,
// keep the picture of the empty room fresh, then paint the output canvas.
import { loadVisionModels } from './vision-models.js';
import { HandSign } from './hand-sign.js';
import { EmptyRoom, ROOM_W } from './empty-room.js';
import { Flock, LEAVE, RETURN } from './flock.js';
import { Stage } from './stage.js';
import { RedEyes } from './red-eyes.js';
import { MSG } from '../shared/prefs.js';
import { loadRoomPhoto, saveRoomPhoto } from './room-photo.js';

const MASK_W = 256; // resolution of the silhouette
const GROW = 6; // how far the cover mask reaches past the silhouette
const CLEAR_FRAMES = 6; // masks in a row a cell must look empty before it is learned
const PHOTO_COUNTDOWN_S = 5;

const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export class VanishingAct {
  constructor({ track, output, prefs, mic, sound, onChange, models = loadVisionModels }) {
    this.track = track;
    this.output = output;
    this.outCtx = output.getContext('2d', { alpha: false });
    this.mic = mic;
    this.sound = sound;
    this.onChange = onChange;
    this.state = 'present';
    this.sign = new HandSign();
    this.eyes = new RedEyes();
    this.setPrefs(prefs);
    this.models = null;
    this.error = null;
    this.frameNo = 0;
    this.closed = false;
    this.handBoxes = [];
    this.roomPhoto = null; // canvas at camera resolution
    this.photoJob = null;
    sound?.load();
    try {
      this.stage = new Stage(); // compile up front so the first vanish is smooth
    } catch (err) {
      this.fail(err);
    }
    models().then((m) => (this.models = m)).catch((err) => this.fail(err));
    this.run();
  }

  fail(err) {
    this.error = err;
    console.error('[Crow Vanish]', err);
  }

  setPrefs(prefs) {
    this.prefs = prefs;
    this.sign.holdMs = Number(prefs.holdMs) || 500;
    if (this.sound) this.sound.volume = Number(prefs.volume);
  }

  // ---------------------------------------------------------------- frames

  async run() {
    if ('MediaStreamTrackProcessor' in window) {
      const reader = new MediaStreamTrackProcessor({ track: this.track }).readable.getReader();
      while (!this.closed) {
        const { value: frame, done } = await reader.read().catch(() => ({ done: true }));
        if (done) break;
        try {
          this.tick(frame, frame.displayWidth, frame.displayHeight);
        } catch (err) {
          console.error('[Crow Vanish] frame error', err);
        } finally {
          frame.close();
        }
      }
    } else {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = new MediaStream([this.track]);
      await video.play().catch(() => {});
      await new Promise((finish) => {
        const step = () => {
          if (this.closed || this.track.readyState === 'ended') return finish();
          if (video.videoWidth) this.tick(video, video.videoWidth, video.videoHeight);
          video.requestVideoFrameCallback(step);
        };
        this.track.addEventListener('ended', finish);
        video.requestVideoFrameCallback(step);
      });
    }
    this.close();
  }

  ensureBuffers(w, h) {
    if (this.frameW === w && this.frameH === h) return;
    this.frameW = this.output.width = w;
    this.frameH = this.output.height = h;
    this.aspect = w / h;
    const rh = Math.round((ROOM_W * h) / w);
    const mh = Math.round((MASK_W * h) / w);
    const n = MASK_W * mh;
    this.maskW = MASK_W;
    this.maskH = mh;
    this.work = makeCanvas(ROOM_W, rh);
    this.workCtx = this.work.getContext('2d', { willReadFrequently: true });
    this.cover = new Uint8ClampedArray(n); // the person, exactly
    this.scratch = new Uint8ClampedArray(n);
    this.held = new Float32Array(n); // the person and hands, grown, slow to let go
    this.clearRun = new Uint8Array(n);
    this.maskImg = new ImageData(MASK_W, mh);
    this.safeImg = new ImageData(MASK_W, mh);
    this.maskSmall = makeCanvas(MASK_W, mh);
    this.safeMask = makeCanvas(MASK_W, mh);
    this.patch = makeCanvas(ROOM_W, rh);
    this.plate = makeCanvas(w, h); // this frame's empty room
    this.room = new EmptyRoom(ROOM_W, rh);
    this.centre = [0, 0];
    this.haveMask = false;
    this.roomPhoto = null;
    this.flock = null;
    if (this.state === 'leaving') this.setState('gone');
    if (this.state === 'returning') this.finishReturn();
    loadRoomPhoto(w, h).then((img) => {
      if (!img || this.roomPhoto || this.frameW !== w || this.frameH !== h) return;
      this.roomPhoto = makeCanvas(w, h);
      this.roomPhoto.getContext('2d').drawImage(img, 0, 0, w, h);
      this.onChange?.();
    });
  }

  tick(source, w, h) {
    if (!w || !h) return;
    this.ensureBuffers(w, h);
    const now = performance.now();
    this.frameNo++;
    this.workCtx.drawImage(source, 0, 0, this.work.width, this.work.height);
    const present = this.state === 'present';
    if (this.models) {
      // The sign is ignored mid-effect, so a glance now and then is enough
      // there. It frees up time for drawing.
      if (!this.flock || this.frameNo % 3 === 0) this.watchHands(now);
      if (!present || this.frameNo % 2 === 0) this.segment(now);
      // Learn the room only while you're visible, so nothing of you leaks in.
      if (present && this.haveMask && this.frameNo % 3 === 0) {
        this.room.learn(this.work, this.safeMask);
        if (!this.roomPhoto) this.room.askAi();
      }
    }
    // Run the face tracker once early: its first frame is slow, and that
    // stall shouldn't land in the middle of the effect.
    if (this.haveMask && !this.faceWarm) {
      this.faceWarm = true;
      this.watchFace(now);
    }
    if (this.photoJob) this.runPhotoJob(source, now);
    this.paint(source, now);
  }

  watchHands(now) {
    const hands = this.models.hands.detectForVideo(this.work, now).landmarks || [];
    // The person cut-out often misses a raised hand, so tracked hands are
    // always covered too.
    this.handBoxes = hands.map((points) => {
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const px = (x1 - x0) * 0.35 + 0.02;
      const py = (y1 - y0) * 0.35 + 0.02;
      return [x0 - px, y0 - py, x1 + px, y1 + py * 2.5];
    });
    if (this.sign.update(hands, now, this.aspect)) this.toggle('hand sign');
  }

  watchFace(now) {
    const face = this.models.faces.detectForVideo(this.work, now).faceLandmarks?.[0];
    this.eyes.track(face, this.frameW, this.frameH);
  }

  segment(now) {
    this.models.people.segmentForVideo(this.work, now, (result) => {
      const mask = result.confidenceMasks?.[0];
      if (!mask) return;
      this.readMask(mask.getAsFloat32Array(), mask.width, mask.height);
      mask.close?.();
    });
  }

  readMask(conf, mw, mh) {
    const { maskW: w, maskH: h, cover, scratch, held, clearRun } = this;
    let cx = 0;
    let cy = 0;
    let cn = 0;
    for (let y = 0; y < h; y++) {
      const sy = Math.min(mh - 1, Math.floor(((y + 0.5) * mh) / h));
      for (let x = 0; x < w; x++) {
        const sx = Math.min(mw - 1, Math.floor(((x + 0.5) * mw) / w));
        const v = conf[sy * mw + sx] * 255;
        cover[y * w + x] = v;
        if (v > 128) {
          cx += x;
          cy += y;
          cn++;
        }
      }
    }
    this.filled = cn / (w * h);
    if (cn > 40) this.centre = [((cx / cn + 0.5) / w - 0.5) * 2 * this.aspect, (0.5 - (cy / cn + 0.5) / h) * 2];

    // Cover mask: anything even slightly person-like, plus hands, grown.
    const loose = new Uint8Array(w * h);
    for (let i = 0; i < loose.length; i++) loose[i] = cover[i] > 30 ? 1 : 0;
    for (const [x0, y0, x1, y1] of this.handBoxes) {
      const ax = Math.max(0, Math.floor(x0 * w));
      const bx = Math.min(w - 1, Math.ceil(x1 * w));
      const by = Math.min(h - 1, Math.ceil(y1 * h));
      for (let y = Math.max(0, Math.floor(y0 * h)); y <= by; y++) loose.fill(1, y * w + ax, y * w + bx + 1);
    }
    // Grow by running outward from the last person cell seen in each direction.
    const spread = (from, to, count, length, stepOuter, stepInner) => {
      to.fill(0);
      for (let o = 0; o < count; o++) {
        for (const dir of [1, -1]) {
          let since = GROW + 1;
          for (let k = 0; k < length; k++) {
            const i = o * stepOuter + (dir > 0 ? k : length - 1 - k) * stepInner;
            since = from[i] ? 0 : since + 1;
            if (since <= GROW) to[i] = 1;
          }
        }
      }
    };
    spread(loose, scratch, h, w, w, 1);
    spread(scratch, loose, w, h, 1, w);
    const present = this.state === 'present';
    for (let i = 0; i < loose.length; i++) {
      const v = loose[i] * 255;
      held[i] = present ? v : Math.max(v, held[i] * 0.93);
      clearRun[i] = v ? 0 : Math.min(255, clearRun[i] + 1);
      this.maskImg.data[i * 4 + 3] = held[i];
      this.safeImg.data[i * 4 + 3] = clearRun[i] >= CLEAR_FRAMES ? 255 : 0;
    }
    this.maskSmall.getContext('2d').putImageData(this.maskImg, 0, 0);
    this.safeMask.getContext('2d').putImageData(this.safeImg, 0, 0);
    this.haveMask = true;
  }

  // ---------------------------------------------------------------- room photo

  startRoomPhoto() {
    this.photoJob = { at: performance.now() + PHOTO_COUNTDOWN_S * 1000 };
    this.onChange?.();
  }

  clearRoomPhoto() {
    this.roomPhoto = null;
    saveRoomPhoto(null);
    this.onChange?.();
  }

  runPhotoJob(source, now) {
    const job = this.photoJob;
    if (job.done || now < job.at) return;
    job.done = true;
    if (this.haveMask && this.filled > 0.03) {
      job.message = 'You were still in the picture. Try again and step fully out of view.';
    } else {
      const c = makeCanvas(this.frameW, this.frameH);
      c.getContext('2d').drawImage(source, 0, 0, this.frameW, this.frameH);
      this.roomPhoto = c;
      saveRoomPhoto(c);
      job.message = 'Room photo saved.';
    }
    setTimeout(() => {
      if (this.photoJob !== job) return;
      this.photoJob = null;
      this.onChange?.();
    }, 4000);
    this.onChange?.();
  }

  // ---------------------------------------------------------------- painting

  /** Paint this frame's empty room into `ctx`. */
  paintRoom(ctx, source) {
    if (this.roomPhoto) {
      ctx.drawImage(this.roomPhoto, 0, 0, this.frameW, this.frameH);
      return;
    }
    // No photo: live video, with the learned room patched over you.
    ctx.drawImage(source, 0, 0, this.frameW, this.frameH);
    const { width: w, height: h } = this.patch;
    const p = this.patch.getContext('2d');
    p.globalCompositeOperation = 'copy';
    p.filter = 'blur(4px)';
    p.drawImage(this.maskSmall, 0, 0, w, h);
    p.filter = 'none';
    p.globalCompositeOperation = 'source-in';
    p.drawImage(this.room.render(), 0, 0);
    ctx.drawImage(this.patch, 0, 0, this.frameW, this.frameH);
  }

  paint(source, now) {
    const { outCtx: ctx, frameW: w, frameH: h } = this;
    if (this.state === 'present') {
      ctx.drawImage(source, 0, 0, w, h);
    } else if (this.state === 'gone' || !this.flock) {
      this.paintRoom(ctx, source);
    } else {
      const t = (now - this.startedAt) / 1000;
      const { power, dim } = this.flock.eyesAt(t);
      // Only look for your eyes while your face is there to be seen.
      const faceShows = this.state === 'returning' ? t > RETURN.from + 0.4 : t < LEAVE.to;
      if (power > 0 && faceShows) this.watchFace(now);
      const live = this.eyes.paint(source, w, h, power, dim, t);
      const plate = this.plate.getContext('2d');
      this.paintRoom(plate, source);
      if (dim > 0) {
        plate.fillStyle = `rgba(8, 0, 4, ${dim})`;
        plate.fillRect(0, 0, w, h);
      }
      ctx.drawImage(
        this.stage.draw({
          live,
          room: this.plate,
          cover: this.cover,
          coverW: this.maskW,
          coverH: this.maskH,
          width: w,
          height: h,
          flock: this.flock,
          t,
          shift: [this.centre[0] - this.flockCentre[0], this.centre[1] - this.flockCentre[1]],
          redSky: this.prefs.redSky,
        }),
        0, 0, w, h
      );
      if (t >= this.flock.timing.total) {
        this.flock = null;
        if (this.state === 'leaving') this.setState('gone');
        else this.finishReturn();
      }
    }
    if (this.photoJob) this.drawCountdown(now);
  }

  drawCountdown(now) {
    const { outCtx: ctx, photoJob: job } = this;
    const text = job.done ? job.message : `Step out of view… ${Math.ceil((job.at - now) / 1000)}`;
    const size = Math.round(this.frameH / 18);
    ctx.save();
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    const width = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect((this.frameW - width) / 2 - size, size, width + size * 2, size * 1.8);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, (this.frameW - width) / 2, size * 1.9);
    ctx.restore();
  }

  // ---------------------------------------------------------------- control

  toggle(reason = 'manual') {
    if (!this.haveMask || !this.stage || this.stage.lost) return;
    if (this.state !== 'present' && this.state !== 'gone') return; // let the crows finish
    const leaving = this.state === 'present';
    const flock = new Flock(leaving ? 'leave' : 'return', {
      cover: this.cover,
      w: this.maskW,
      h: this.maskH,
      aspect: this.aspect,
      size: this.prefs.flock,
    });
    if (leaving && flock.empty) return; // nobody in the picture
    if (leaving && !this.roomPhoto && !this.room.aiFresh) {
      this.room.quickFill();
      this.room.askAi({ force: true });
    }
    this.flock = flock;
    this.eyes.forget();
    this.flockCentre = [...this.centre];
    this.startedAt = performance.now();
    this.sound?.play(flock.mode);
    if (leaving && this.prefs.muteMic) this.mic.mute();
    this.setState(leaving ? 'leaving' : 'returning');
    console.info(`[Crow Vanish] ${reason} → ${this.state}`);
  }

  /** Handle a message from the popup or the keyboard shortcut. */
  answer(msg) {
    if (msg?.type === MSG.TOGGLE) this.toggle(msg.reason);
    else if (msg?.type === MSG.ROOM_PHOTO) this.startRoomPhoto();
    else if (msg?.type === MSG.ROOM_PHOTO_CLEAR) this.clearRoomPhoto();
    else if (msg?.type !== MSG.STATUS) return null;
    return this.status();
  }

  finishReturn() {
    this.mic.unmute();
    this.setState('present');
  }

  setState(state) {
    this.state = state;
    this.onChange?.();
  }

  status() {
    const now = performance.now();
    const job = this.photoJob;
    return {
      state: this.state,
      ready: !!this.models && this.haveMask,
      error: this.error ? String(this.error.message || this.error) : null,
      aiFill: this.room?.aiReadyAt ? 'ready' : 'waiting',
      handSeen: now - this.sign.handAt < 500,
      signSeen: now - this.sign.lastSeen < 400,
      roomPhoto: !!this.roomPhoto,
      photo: !job ? null : job.done ? { message: job.message } : { countdown: Math.max(0, Math.ceil((job.at - now) / 1000)) },
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.sound?.stop();
    this.mic.unmute();
    this.stage?.close();
    this.onChange?.(this);
  }
}
