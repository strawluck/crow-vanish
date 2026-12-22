// Crow Vanish — page hook (runs in the page's MAIN world at document_start).
//
// The meeting app asks the browser for the camera. We hand it a canvas-backed
// track instead and give the real camera stream to the extension's isolated
// content script, which does all the processing and paints into that canvas.
// Nothing here sends media anywhere; it only re-routes it inside this tab.
(function installCrowVanishHook() {
  'use strict';

  const PORT_EVENT = 'crowvanish:port';
  const proto = window.MediaDevices && MediaDevices.prototype;
  if (!proto || proto.__crowVanishHooked) return;
  Object.defineProperty(proto, '__crowVanishHooked', { value: true });

  const originalGetUserMedia = proto.getUserMedia;

  // Pass DOM nodes to the isolated world. Both worlds share the DOM, so the
  // content script receives the very same <video>/<canvas> elements and can
  // read the MediaStream from video.srcObject. It answers synchronously by
  // setting data-accepted on the port element.
  function offerToExtension(kind, stream, canvas) {
    const port = document.createElement('crow-vanish-port');
    port.hidden = true;
    const holder = document.createElement('video');
    holder.muted = true;
    holder.srcObject = stream;
    port.appendChild(holder);
    if (canvas) port.appendChild(canvas);

    (document.documentElement || document.body).appendChild(port);
    port.dispatchEvent(new CustomEvent(PORT_EVENT, { bubbles: true, detail: kind }));
    const accepted = port.getAttribute('data-accepted') === '1';
    port.remove();
    return accepted;
  }

  // Fake camera tracks we handed out, and mic tracks the extension knows about.
  // Teams (and others) clone tracks, so clones have to be followed too.
  const fakeFamily = new WeakMap(); // fake track -> { real, canvas, live:Set }
  const knownMics = new WeakSet();
  const nativeClone = MediaStreamTrack.prototype.clone;

  // Make a canvas track look like the real camera it stands in for. The real
  // camera only stops once every fake (the original and all clones) is stopped,
  // the same way clones of a real camera track behave.
  function mirrorTrack(fake, family) {
    const { real, canvas } = family;
    const own = (name, fn) =>
      Object.defineProperty(fake, name, { value: fn, configurable: true, writable: true });

    Object.defineProperty(fake, 'label', { get: () => real.label, configurable: true });
    own('getSettings', () => ({
      ...real.getSettings(),
      width: canvas.width,
      height: canvas.height,
    }));
    own('getCapabilities', () => (real.getCapabilities ? real.getCapabilities() : {}));
    own('getConstraints', () => real.getConstraints());
    own('applyConstraints', (c) => real.applyConstraints(c));

    family.live.add(fake);
    fakeFamily.set(fake, family);
    const stopFake = fake.stop.bind(fake);
    own('stop', () => {
      stopFake();
      family.live.delete(fake);
      if (!family.live.size) real.stop();
    });
    real.addEventListener('ended', () => {
      if (fake.readyState === 'ended') return;
      stopFake();
      fake.dispatchEvent(new Event('ended'));
    });
  }

  function cloneWithCrows() {
    const copy = nativeClone.call(this);
    try {
      const family = fakeFamily.get(this);
      if (family) mirrorTrack(copy, family);
      else if (knownMics.has(this)) offerMics(new MediaStream([copy]));
    } catch (err) {
      console.warn('[Crow Vanish] clone passthrough after error:', err);
    }
    return copy;
  }

  function offerMics(stream) {
    for (const t of stream.getAudioTracks()) knownMics.add(t);
    offerToExtension('mic', stream, null);
  }

  function swapCamera(stream) {
    const real = stream.getVideoTracks()[0];
    if (!real) return stream;

    const s = real.getSettings();
    const canvas = document.createElement('canvas');
    canvas.width = s.width || 1280;
    canvas.height = s.height || 720;

    for (const t of stream.getAudioTracks()) knownMics.add(t);
    if (!offerToExtension('camera', stream, canvas)) return stream; // extension off

    const fake = canvas.captureStream(Math.round(s.frameRate || 30)).getVideoTracks()[0];
    mirrorTrack(fake, { real, canvas, live: new Set() });
    return new MediaStream([fake, ...stream.getAudioTracks()]);
  }

  async function getUserMediaWithCrows(constraints) {
    const stream = await originalGetUserMedia.call(this, constraints);
    try {
      if (constraints && constraints.video && stream.getVideoTracks().length) {
        return swapCamera(stream);
      }
      if (stream.getAudioTracks().length) offerMics(stream);
    } catch (err) {
      console.warn('[Crow Vanish] passthrough after error:', err);
    }
    return stream;
  }

  Object.defineProperty(MediaStreamTrack.prototype, 'clone', {
    value: cloneWithCrows,
    configurable: true,
    writable: true,
  });

  Object.defineProperty(proto, 'getUserMedia', {
    value: getUserMediaWithCrows,
    configurable: true,
    writable: true,
  });
})();
