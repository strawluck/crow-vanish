// The effect in a full window, without a meeting. Nothing is drawn over the
// picture: use the hand sign, the extension's popup, or the keyboard.
import { loadPrefs, watchPrefs } from '../shared/prefs.js';
import { VanishingAct } from '../content/vanishing-act.js';
import { CrowSound } from '../content/crow-sound.js';

(async () => {
  const view = document.getElementById('view');
  let prefs = await loadPrefs();
  let act;
  const sound = new CrowSound();
  const keys = {
    v: () => act?.toggle('key'),
    r: () => act?.state === 'present' && act.startRoomPhoto(),
  };
  addEventListener('keydown', (e) => {
    sound.wake();
    if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) keys[e.key.toLowerCase()]?.();
  });
  addEventListener('pointerdown', () => sound.wake());

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    act = new VanishingAct({
      track: stream.getVideoTracks()[0],
      output: view,
      prefs,
      sound,
      mic: { mute() {}, unmute() {} },
      // The countdown text would read backwards in the mirrored view.
      onChange: () => view.classList.toggle('unmirrored', !!act?.photoJob),
    });
  } catch (err) {
    const note = document.getElementById('problem');
    note.textContent = `Could not open the camera (${err.name}). Allow it for this page and reload.`;
    note.hidden = false;
    return;
  }
  watchPrefs((patch) => act.setPrefs((prefs = { ...prefs, ...patch })));
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    const answer = act.answer(msg);
    if (answer) reply(answer);
    return false;
  });
})();
