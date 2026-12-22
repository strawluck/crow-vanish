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
  async function loadPrefs() {
    try {
      const stored = await chrome.storage.sync.get(PREF_DEFAULTS);
      return { ...PREF_DEFAULTS, ...stored };
    } catch {
      return { ...PREF_DEFAULTS };
    }
  }
  function savePrefs(patch) {
    return chrome.storage.sync.set(patch);
  }
  var MSG = Object.freeze({
    TOGGLE: "crowvanish/toggle",
    STATUS: "crowvanish/status",
    ROOM_PHOTO: "crowvanish/room-photo",
    ROOM_PHOTO_CLEAR: "crowvanish/room-photo-clear",
    INPAINT: "crowvanish/inpaint"
  });

  // src/shared/status-text.js
  function describeStatus(s) {
    if (!s) return ["off", "No camera in this tab yet. Join a call and turn it on."];
    if (s.error) return ["busy", `Something went wrong: ${s.error}`];
    if (!s.ready) return ["busy", "Getting ready\u2026"];
    return {
      present: ["ok", "Ready. Hold up the hand sign to vanish."],
      leaving: ["gone", "Scattering into crows\u2026"],
      gone: ["gone", "Gone. Hold up the sign again to return."],
      returning: ["busy", "The crows are bringing you back\u2026"]
    }[s.state];
  }

  // src/popup/popup.js
  var $ = (id) => document.getElementById(id);
  var show = {
    holdMs: (v) => `${(v / 1e3).toFixed(1)} s`,
    volume: (v) => `${Math.round(v * 100)}%`
  };
  var prefs;
  var thumb = null;
  function bind(id) {
    const input = $(id);
    const isCheck = input.type === "checkbox";
    if (isCheck) input.checked = !!prefs[id];
    else input.value = prefs[id];
    const label = () => show[id] && ($(`${id}Out`).textContent = show[id](Number(input.value)));
    label();
    input.addEventListener(isCheck || input.tagName === "SELECT" ? "change" : "input", () => {
      prefs[id] = isCheck ? input.checked : input.type === "range" ? Number(input.value) : input.value;
      label();
      save();
      refresh();
    });
  }
  var saving;
  function save() {
    clearTimeout(saving);
    saving = setTimeout(() => savePrefs(prefs), 150);
  }
  addEventListener("pagehide", () => prefs && savePrefs(prefs));
  async function ask(type) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    try {
      return await chrome.tabs.sendMessage(tab.id, { type, reason: "popup" });
    } catch {
      return null;
    }
  }
  function render(s) {
    const [tone, text] = prefs.enabled ? describeStatus(s) : ["off", "Off. Turn it on, then restart your camera."];
    $("status").className = `status ${tone}`;
    $("status").textContent = text;
    const settled = prefs.enabled && s?.ready && !s.error && (s.state === "present" || s.state === "gone");
    $("toggle").disabled = !settled;
    $("toggle").textContent = s?.state === "gone" ? "Bring me back" : "Vanish";
    $("signSeen").textContent = !s?.ready ? "" : s.signSeen ? "Sign seen \u2713" : s.handSeen ? "Hand seen" : "No hand in view";
    const hasPhoto = s ? s.roomPhoto : !!thumb;
    const counting = s?.photo?.countdown !== void 0;
    $("roomThumb").hidden = !thumb || !hasPhoto;
    $("roomMode").textContent = hasPhoto ? "Saved" : "Not taken";
    $("takePhoto").disabled = !s?.ready || s.state !== "present" || counting;
    $("takePhoto").textContent = hasPhoto ? "Retake photo" : "Take photo";
    $("clearPhoto").hidden = !hasPhoto;
    $("roomNote").textContent = counting ? `Step out of view\u2026 ${s.photo.countdown}` : s?.photo?.message ?? (hasPhoto ? "Retake it if you move your camera or the light changes." : "Do this first. Click, then step out of view for 5 seconds.");
  }
  var refresh = async () => render(await ask(MSG.STATUS));
  async function loadThumb() {
    const { roomPhoto } = await chrome.storage.local.get("roomPhoto");
    thumb = roomPhoto?.src ?? null;
    if (thumb) $("roomThumb").src = thumb;
  }
  (async () => {
    prefs = await loadPrefs();
    ["enabled", "holdMs", "flock", "volume", "redSky", "muteMic"].forEach(bind);
    $("toggle").addEventListener("click", async () => render(await ask(MSG.TOGGLE)));
    $("takePhoto").addEventListener("click", async () => render(await ask(MSG.ROOM_PHOTO)));
    $("clearPhoto").addEventListener("click", async () => {
      await chrome.storage.local.remove("roomPhoto");
      thumb = null;
      render(await ask(MSG.ROOM_PHOTO_CLEAR));
    });
    $("studio").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("studio/studio.html") }));
    $("editShortcut").addEventListener("click", (e) => {
      e.preventDefault();
      chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
    });
    chrome.storage.onChanged.addListener((changes, area) => area === "local" && changes.roomPhoto && loadThumb().then(refresh));
    const command = (await chrome.commands.getAll()).find((c) => c.name === "crow-toggle");
    $("shortcut").textContent = command?.shortcut || "not set";
    await loadThumb();
    refresh();
    setInterval(refresh, 400);
  })();
})();
