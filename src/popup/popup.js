import { loadPrefs, savePrefs, MSG } from '../shared/prefs.js';
import { describeStatus } from '../shared/status-text.js';

const $ = (id) => document.getElementById(id);
const show = {
  holdMs: (v) => `${(v / 1000).toFixed(1)} s`,
  volume: (v) => `${Math.round(v * 100)}%`,
};
let prefs;
let thumb = null;

function bind(id) {
  const input = $(id);
  const isCheck = input.type === 'checkbox';
  if (isCheck) input.checked = !!prefs[id];
  else input.value = prefs[id];
  const label = () => show[id] && ($(`${id}Out`).textContent = show[id](Number(input.value)));
  label();
  input.addEventListener(isCheck || input.tagName === 'SELECT' ? 'change' : 'input', () => {
    prefs[id] = isCheck ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
    label();
    save();
    refresh();
  });
}

// chrome.storage.sync limits writes per minute, so slider drags are batched.
let saving;
function save() {
  clearTimeout(saving);
  saving = setTimeout(() => savePrefs(prefs), 150);
}
addEventListener('pagehide', () => prefs && savePrefs(prefs));

async function ask(type) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    return await chrome.tabs.sendMessage(tab.id, { type, reason: 'popup' });
  } catch {
    return null; // no camera running in this tab
  }
}

function render(s) {
  const [tone, text] = prefs.enabled ? describeStatus(s) : ['off', 'Off. Turn it on, then restart your camera.'];
  $('status').className = `status ${tone}`;
  $('status').textContent = text;
  const settled = prefs.enabled && s?.ready && !s.error && (s.state === 'present' || s.state === 'gone');
  $('toggle').disabled = !settled;
  $('toggle').textContent = s?.state === 'gone' ? 'Bring me back' : 'Vanish';
  $('signSeen').textContent = !s?.ready ? '' : s.signSeen ? 'Sign seen ✓' : s.handSeen ? 'Hand seen' : 'No hand in view';

  const hasPhoto = s ? s.roomPhoto : !!thumb;
  const counting = s?.photo?.countdown !== undefined;
  $('roomThumb').hidden = !thumb || !hasPhoto;
  $('roomMode').textContent = hasPhoto ? 'Saved' : 'Not taken';
  $('takePhoto').disabled = !s?.ready || s.state !== 'present' || counting;
  $('takePhoto').textContent = hasPhoto ? 'Retake photo' : 'Take photo';
  $('clearPhoto').hidden = !hasPhoto;
  $('roomNote').textContent = counting
    ? `Step out of view… ${s.photo.countdown}`
    : s?.photo?.message ?? (hasPhoto
      ? 'Retake it if you move your camera or the light changes.'
      : 'Do this first. Click, then step out of view for 5 seconds.');
}

const refresh = async () => render(await ask(MSG.STATUS));

async function loadThumb() {
  const { roomPhoto } = await chrome.storage.local.get('roomPhoto');
  thumb = roomPhoto?.src ?? null;
  if (thumb) $('roomThumb').src = thumb;
}

(async () => {
  prefs = await loadPrefs();
  ['enabled', 'holdMs', 'flock', 'volume', 'redSky', 'muteMic'].forEach(bind);
  $('toggle').addEventListener('click', async () => render(await ask(MSG.TOGGLE)));
  $('takePhoto').addEventListener('click', async () => render(await ask(MSG.ROOM_PHOTO)));
  $('clearPhoto').addEventListener('click', async () => {
    await chrome.storage.local.remove('roomPhoto');
    thumb = null;
    render(await ask(MSG.ROOM_PHOTO_CLEAR));
  });
  $('studio').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('studio/studio.html') }));
  $('editShortcut').addEventListener('click', (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });
  chrome.storage.onChanged.addListener((changes, area) => area === 'local' && changes.roomPhoto && loadThumb().then(refresh));
  const command = (await chrome.commands.getAll()).find((c) => c.name === 'crow-toggle');
  $('shortcut').textContent = command?.shortcut || 'not set';
  await loadThumb();
  refresh();
  setInterval(refresh, 400);
})();
