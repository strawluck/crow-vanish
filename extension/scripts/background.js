(() => {
  // src/shared/prefs.js
  var PREF_DEFAULTS = Object.freeze({
    enabled: true,
    holdMs: 500,
    // how long to hold the hand sign
    flock: "medium",
    // small | medium | large
    redSky: true,
    // the crimson sky behind the crows, and its flicker
    volume: 0.8,
    // 0 … 1, played on this computer only
    muteMic: true
    // mute while vanished
  });
  var MSG = Object.freeze({
    TOGGLE: "crowvanish/toggle",
    STATUS: "crowvanish/status",
    ROOM_PHOTO: "crowvanish/room-photo",
    ROOM_PHOTO_CLEAR: "crowvanish/room-photo-clear",
    INPAINT: "crowvanish/inpaint"
  });

  // src/background/worker.js
  var INPAINTER = "inpainter/inpainter.html";
  var opening = null;
  async function ensureInpainter() {
    const url = chrome.runtime.getURL(INPAINTER);
    const existing = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [url]
    });
    if (existing.length) return;
    opening ??= chrome.offscreen.createDocument({
      url: INPAINTER,
      reasons: ["WORKERS"],
      justification: "Runs the local AI model that paints the empty room behind you."
    }).finally(() => opening = null);
    await opening;
  }
  async function toggleActiveTab(reason) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.id) return null;
    try {
      return await chrome.tabs.sendMessage(tab.id, { type: MSG.TOGGLE, reason });
    } catch {
      return null;
    }
  }
  chrome.commands.onCommand.addListener((command) => {
    if (command === "crow-toggle") toggleActiveTab("shortcut");
  });
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === MSG.INPAINT && !msg.forwarded) {
      ensureInpainter().then(() => chrome.runtime.sendMessage({ ...msg, forwarded: true })).then(reply).catch((err) => reply({ ok: false, error: String(err) }));
      return true;
    }
    return false;
  });
})();
