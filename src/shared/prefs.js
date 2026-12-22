// User preferences, stored in chrome.storage.sync so they follow the profile.
export const PREF_DEFAULTS = Object.freeze({
  enabled: true,
  holdMs: 500, // how long to hold the hand sign
  flock: 'medium', // small | medium | large
  redSky: true, // the crimson sky behind the crows, and its flicker
  volume: 0.8, // 0 … 1, played on this computer only
  muteMic: true, // mute while vanished
});

export async function loadPrefs() {
  try {
    const stored = await chrome.storage.sync.get(PREF_DEFAULTS);
    return { ...PREF_DEFAULTS, ...stored };
  } catch {
    return { ...PREF_DEFAULTS };
  }
}

export function savePrefs(patch) {
  return chrome.storage.sync.set(patch);
}

export function watchPrefs(onChange) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    const patch = {};
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key in PREF_DEFAULTS) patch[key] = newValue;
    }
    if (Object.keys(patch).length) onChange(patch);
  });
}

export const MSG = Object.freeze({
  TOGGLE: 'crowvanish/toggle',
  STATUS: 'crowvanish/status',
  ROOM_PHOTO: 'crowvanish/room-photo',
  ROOM_PHOTO_CLEAR: 'crowvanish/room-photo-clear',
  INPAINT: 'crowvanish/inpaint',
});
