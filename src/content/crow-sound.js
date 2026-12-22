// Plays the crow soundtrack on this computer. The files are made by
// tools/make-sounds.py and line up with the timings in flock.js.
export class CrowSound {
  constructor() {
    this.volume = 0.8;
    this.clips = {};
    this.playing = null;
  }

  async load() {
    this.ctx ??= new AudioContext();
    this.loading ??= Promise.all(
      ['leave', 'return'].map(async (name) => {
        const file = await fetch(chrome.runtime.getURL(`sounds/${name}.mp3`));
        this.clips[name] = await this.ctx.decodeAudioData(await file.arrayBuffer());
      })
    ).catch((err) => console.warn('[Crow Vanish] could not load the crow sounds', err));
    return this.loading;
  }

  /** Browsers keep audio asleep until you've clicked or typed in the page. */
  wake() {
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  play(name) {
    this.stop();
    if (!this.clips[name] || this.volume <= 0) return;
    this.wake();
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = this.clips[name];
    gain.gain.value = this.volume;
    source.connect(gain).connect(this.ctx.destination);
    source.start();
    this.playing = { source, gain };
  }

  stop() {
    const { playing, ctx } = this;
    if (!playing) return;
    playing.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    playing.source.stop(ctx.currentTime + 0.3);
    this.playing = null;
  }
}
