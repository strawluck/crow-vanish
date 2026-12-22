// Crow Vanish — isolated-world content script.
// Receives the camera and mic from page-hook.js and runs a VanishingAct for
// each camera the meeting opens.
import { loadPrefs, watchPrefs, PREF_DEFAULTS } from '../shared/prefs.js';
import { VanishingAct } from './vanishing-act.js';
import { MicSwitch } from './mic-switch.js';
import { CrowSound } from './crow-sound.js';

let prefs = { ...PREF_DEFAULTS };
const acts = new Set();
const mic = new MicSwitch();
const sound = new CrowSound();

function applyPrefs(next) {
  prefs = next;
  for (const act of acts) act.setPrefs(prefs);
}
loadPrefs().then(applyPrefs);
watchPrefs((patch) => applyPrefs({ ...prefs, ...patch }));

document.addEventListener(
  'crowvanish:port',
  (event) => {
    const port = event.target;
    const stream = port.querySelector('video')?.srcObject;
    if (!stream) return;
    for (const t of stream.getAudioTracks()) mic.adopt(t);

    if (event.detail !== 'camera' || !prefs.enabled) return;
    const track = stream.getVideoTracks()[0];
    const output = port.querySelector('canvas');
    if (!track || !output) return;
    acts.add(new VanishingAct({ track, output, prefs, mic, sound, onChange: (closed) => closed && acts.delete(closed) }));
    port.setAttribute('data-accepted', '1');
  },
  true
);

addEventListener('pointerdown', () => sound.wake(), true);
addEventListener('keydown', () => sound.wake(), true);

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const act = [...acts].at(-1);
  if (!act) return false; // let the frame that owns the camera answer
  const answer = act.answer(msg);
  if (answer) reply(answer);
  return false;
});
