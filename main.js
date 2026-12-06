const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const { OpenRGBBackend } = require("./backends/openrgb");
const { VIABackend } = require("./backends/via");
const { LConnectBackend } = require("./backends/lconnect");
const { HIDPPBackend } = require("./backends/hidpp");
const { Engine, EFFECTS, EFFECT_INFO } = require("./engine");
const { capabilities } = require("./capabilities");
const { PresetStore } = require("./presets");
const { KrakenScreen } = require("./kraken-screen");

const DEFAULTS = { enabled: true, effect: "static", color: "#7c3aed", color2: "#06b6d4", brightness: 100, speed: 5 };

const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
// OpenRGB's SDK server listens on 6742 by default; change it in the app if another program already uses that port.
let store = { openrgb: { host: "127.0.0.1", port: 6742 }, devices: {}, kraken: { enabled: true, brightness: 100, logo: null, tint: true } };

function load() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
    store = { ...store, ...saved, kraken: { ...store.kraken, ...(saved.kraken || {}) } };
  } catch {}
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFileSync(settingsFile(), JSON.stringify(store, null, 2)), 300);
}

const getSettings = (id) => (store.devices[id] ||= { ...DEFAULTS });

let openrgb, via, lconnect, hidpp, engine, win, kraken, presets;
const allDevices = () => [...via.devices, ...openrgb.devices, ...hidpp.devices, ...lconnect.devices];

// What the Kraken screen shows besides the clock: colours follow the Kraken pump ring's StudioRGB settings,
// plus the user's logo (optional; the face falls back to the StudioRGB mark).
const logoUrl = () => (store.kraken.logo && fs.existsSync(store.kraken.logo) ? require("url").pathToFileURL(store.kraken.logo).href : null);
function krakenFace() {
  const ring = openrgb?.devices.find((d) => /kraken/i.test(d.fullName || d.name));
  const s = ring ? getSettings(ring.id) : DEFAULTS;
  const colors = s.effect === "rainbow" || s.effect === "wave" ? { c1: "#ff2a6d", c2: "#05d9e8" }
    : { c1: s.color, c2: ["pulse", "gradient", "flow", "fade"].includes(s.effect) ? s.color2 : s.color };
  return { ...colors, logo: logoUrl(), tint: store.kraken.tint !== false };
}

function snapshot() {
  const devices = allDevices();
  return {
    effectInfo: EFFECT_INFO,
    presets: presets.list().map(({ devices: _d, ...p }) => p),
    activePreset: store.activePreset || null,
    backends: {
      openrgb: openrgb.status, keyboard: via.status, logitech: hidpp.status, lconnect: lconnect.status,
    },
    status: openrgb.status,
    error: openrgb.error || via.error,
    host: openrgb.host,
    port: openrgb.port,
    effects: EFFECTS,
    kraken: { ...store.kraken, status: kraken?.status, error: kraken?.error, temp: kraken?.temp, face: krakenFace() },
    devices: devices.map((d) => ({
      id: d.id, name: d.name, fullName: d.fullName || d.name, vendor: d.vendor, type: d.type, ledCount: d.ledCount,
      backend: d.backend, modes: d.modes, settings: getSettings(d.id), caps: capabilities(d),
    })),
  };
}

const push = () => win?.webContents.send("state", snapshot());

// Settings saved by older versions used OpenRGB list positions in device ids ("orgb:9:G502 X PLUS").
// Move them to the stable ids, matching by device name (highest old position first — the duplicate Logitech
// entry that older versions also listed always came first, so the real device's settings win).
function migrateLegacyIds() {
  let changed = false;
  // Group by name; keep the old order. If there are more old entries than devices (the old duplicate Logitech
  // entry), drop the lowest positions — the duplicate was always listed first.
  const byName = {};
  for (const d of openrgb.devices) (byName[d.fullName || d.name] ||= []).push(d);
  for (const [name, devs] of Object.entries(byName)) {
    const legacy = Object.keys(store.devices)
      .map((k) => k.match(/^orgb:(\d+):(.*)$/)).filter((m) => m && m[2] === name)
      .sort((a, b) => Number(a[1]) - Number(b[1]));
    const usable = legacy.slice(Math.max(0, legacy.length - devs.length));
    devs.forEach((d, i) => {
      if (!usable[i] || store.devices[d.id]) return;
      store.devices[d.id] = store.devices[usable[i][0]];
      changed = true;
    });
    for (const m of legacy) { delete store.devices[m[0]]; changed = true; }
  }
  // presets saved as exact snapshots also key by device id
  for (const p of store.presets || []) {
    if (!p.devices) continue;
    for (const d of openrgb.devices) {
      const k = Object.keys(p.devices).find((key) => /^orgb:\d+:/.test(key) && key.replace(/^orgb:\d+:/, "") === (d.fullName || d.name));
      if (k && !p.devices[d.id]) { p.devices[d.id] = p.devices[k]; delete p.devices[k]; changed = true; }
    }
  }
  if (changed) save();
}

// Never drive one device through two backends (that's what made the mouse flash). For Logitech devices:
//  - per-LED HID++ (LIGHTSYNC mice): our HID++ backend wins — OpenRGB's driver doesn't reach them reliably;
//    the OpenRGB entry is hidden and its saved settings move over.
//  - single-zone HID++ devices: OpenRGB wins if it has them.
// OpenRGB can come up after HID++ at boot, so this runs after either one (re)connects.
function reconcileLogitech() {
  if (!openrgb || !hidpp) return;
  const perLed = new Map(hidpp.devices.filter((d) => d.kind === "per-led").map((d) => [d.hidppName.toLowerCase(), d]));
  openrgb.devices = openrgb.devices.filter((o) => {
    const h = perLed.get((o.fullName || o.name).toLowerCase());
    if (!h) return true;
    if (store.devices[o.id] && !store.devices[h.id]) { store.devices[h.id] = { ...store.devices[o.id] }; save(); }
    return false;
  });
  const names = openrgb.devices.map((d) => (d.fullName || d.name).toLowerCase());
  hidpp.skipNames = names;
  hidpp.devices = hidpp.devices.filter((d) => d.kind === "per-led" || !names.includes(d.hidppName.toLowerCase()));
}

async function connectOpenRGB() {
  await openrgb.connect();
  migrateLegacyIds();
  reconcileLogitech();
  push();
}

app.whenReady().then(async () => {
  load();
  presets = new PresetStore(store, save);
  openrgb = new OpenRGBBackend(store.openrgb);
  via = new VIABackend();
  lconnect = new LConnectBackend();
  hidpp = new HIDPPBackend();
  engine = new Engine({ openrgb, via, lconnect, hidpp }, getSettings);
  engine.start(30);

  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 1040, minHeight: 640,
    show: !process.argv.includes("--hidden"), // at login: start quietly in the tray
    backgroundColor: "#0a0a0a",
    title: "StudioRGB",
    icon: path.join(__dirname, "renderer", "public", "art", "icon.png"),
    autoHideMenuBar: true,
    // Custom dark title bar; the app's top strip is the drag handle, Windows draws the buttons.
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#0a0a0a", symbolColor: "#8b8b8b", height: 39 },
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true },
  });
  // The UI (renderer/, React + shadcn/ui) — build it with `npm run build:ui`.
  win.loadFile(path.join(__dirname, "renderer", "dist", "index.html"));
  // Dev aid: STUDIORGB_SCREENSHOT=<file.png> saves a capture of the window after it settles.
  // STUDIORGB_SCREENSHOT_TABS="Lighting,Kraken screen" also captures those tabs as <file>-<n>.png.
  if (process.env.STUDIORGB_SCREENSHOT) {
    setTimeout(async () => {
      const shot = process.env.STUDIORGB_SCREENSHOT;
      fs.writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
      const tabs = (process.env.STUDIORGB_SCREENSHOT_TABS || "").split(",").filter(Boolean);
      for (const [n, label] of tabs.entries()) {
        await win.webContents.executeJavaScript(`[...document.querySelectorAll('[role=tab]')].find(b => b.textContent.trim() === ${JSON.stringify(label)})?.click()`);
        await new Promise((r) => setTimeout(r, 1500));
        fs.writeFileSync(shot.replace(/\.png$/, `-${n + 1}.png`), (await win.webContents.capturePage()).toPNG());
      }
    }, 6000);
  }

  ipcMain.handle("state", () => snapshot());
  ipcMain.handle("reconnect", async (_e, cfg) => {
    if (cfg) {
      store.openrgb = { host: cfg.host, port: Number(cfg.port) };
      openrgb.host = cfg.host; openrgb.port = Number(cfg.port); save();
    }
    await via.connect();
    await connectOpenRGB();
    await hidpp.connect();
    reconcileLogitech();
    await lconnect.connect();
    return snapshot();
  });
  ipcMain.handle("update", (_e, ids, patch) => {
    for (const id of ids) Object.assign(getSettings(id), patch);
    store.activePreset = null; // manual change = no longer exactly a preset
    save();
    return snapshot();
  });
  // Apply a preset to the given devices (default: all). User snapshots restore each device exactly.
  // Save the current look into each device's own memory, so it shows from power-on until StudioRGB starts.
  ipcMain.handle("save-hardware", async () => {
    const { render } = require("./engine");
    const results = [];
    for (const d of allDevices()) {
      const s = getSettings(d.id);
      const c1 = render({ ...s, effect: "static", brightness: s.brightness }, 1, 0)[0];
      const c2 = render({ ...s, effect: "static", color: s.color2, brightness: s.brightness }, 1, 0)[0];
      let r;
      try {
        if (d.backend === "openrgb") r = await openrgb.saveToHardware(d, s, [c1, c2]);
        else if (d.backend === "via") r = via.saveToHardware(d, s.effect === "off" ? { r: 0, g: 0, b: 0 } : c1);
        else if (d.backend === "hidpp") r = { saved: false, why: "Set its power-on colour in G HUB's onboard memory" };
        else if (d.backend === "lconnect") r = { saved: false, why: "L-Connect's service applies its own saved effect at boot" };
        else r = { saved: false, why: "Not supported" };
      } catch (e) { r = { saved: false, why: e.message }; }
      results.push({ name: d.name, ...r });
    }
    return results;
  });
  ipcMain.handle("preset-apply", (_e, presetId, ids) => { applyPresetById(presetId, ids); return snapshot(); });
  ipcMain.handle("preset-save", (_e, name) => {
    const snap = Object.fromEntries(allDevices().map((d) => [d.id, { ...getSettings(d.id) }]));
    store.activePreset = presets.saveCurrent(String(name || "My preset").slice(0, 40), snap);
    return snapshot();
  });
  ipcMain.handle("preset-delete", (_e, id) => { if (String(id).startsWith("user:")) presets.remove(id); return snapshot(); });
  // Kraken screen logo: copy the chosen image into the settings folder so it survives the original moving.
  ipcMain.handle("kraken-logo", async (_e, action) => {
    if (action === "reset") { store.kraken.logo = null; save(); return snapshot(); }
    const IMG = ["png", "svg", "jpg", "jpeg", "webp"];
    let ext, bytes;
    if (action && typeof action === "object") {
      // dropped onto the drop zone: { name, data: base64 }
      ext = path.extname(String(action.name)).toLowerCase();
      if (!IMG.includes(ext.slice(1))) return snapshot();
      bytes = Buffer.from(String(action.data), "base64");
    } else {
      const r = await dialog.showOpenDialog(win, { title: "Choose a logo for the Kraken screen", properties: ["openFile"],
        filters: [{ name: "Images", extensions: IMG }] });
      if (r.canceled || !r.filePaths[0]) return snapshot();
      ext = path.extname(r.filePaths[0]).toLowerCase();
      bytes = fs.readFileSync(r.filePaths[0]);
    }
    for (const e of IMG) fs.rmSync(path.join(app.getPath("userData"), "kraken-logo." + e), { force: true });
    const dest = path.join(app.getPath("userData"), "kraken-logo" + ext);
    fs.writeFileSync(dest, bytes);
    store.kraken.logo = dest;
    save();
    return snapshot();
  });
  // The OpenRGB server address (e.g. a different port when another app already uses 6742).
  ipcMain.handle("openrgb-server", async (_e, cfg) => {
    store.openrgb = { host: String(cfg.host || "127.0.0.1"), port: Number(cfg.port) || 6742 };
    openrgb.host = store.openrgb.host; openrgb.port = store.openrgb.port;
    save();
    await connectOpenRGB();
    return snapshot();
  });
  ipcMain.handle("kraken", async (_e, patch) => {
    store.kraken = { ...store.kraken, ...patch };
    save();
    if ("enabled" in patch) store.kraken.enabled ? await kraken.start() : await kraken.stop();
    if ("brightness" in patch) await kraken.setBrightness(store.kraken.brightness);
    return snapshot();
  });
  ipcMain.handle("hardware-mode", async (_e, id, mode) => {
    const dev = openrgb.devices.find((d) => d.id === id);
    if (!dev) return snapshot();
    getSettings(id).enabled = false; // stop the engine overriding the device's own effect
    save();
    await openrgb.setHardwareMode(dev, mode);
    return snapshot();
  });

  await via.connect();
  await connectOpenRGB(); // first, so HID++ can skip devices OpenRGB already drives
  await hidpp.connect();
  reconcileLogitech();
  await lconnect.connect();
  kraken = new KrakenScreen(krakenFace);
  if (store.kraken.enabled) kraken.start().then(push);
  if (process.env.STUDIORGB_KRAKEN_PREVIEW) setInterval(() => console.log("[kraken]", kraken.status, kraken.error || "", "temp", kraken.temp, "shown bucket", kraken.lcd.shown), 4000);
  // Auto-retry while OpenRGB or the L-Connect service isn't reachable.
  setInterval(async () => {
    if (openrgb.status !== "connected") connectOpenRGB();
    if (lconnect.status !== "connected") { await lconnect.connect(); if (lconnect.status === "connected") push(); }
  }, 5000);
  // A wireless Logitech mouse that was asleep during the first scan doesn't show up — rescan once a minute
  // (a scan briefly blocks, so not more often) until it's found, for up to 30 minutes.
  let logitechRescans = 0;
  const rescan = setInterval(async () => {
    if (hidpp.mouseFound || hidpp.missed === 0 || ++logitechRescans > 30) return clearInterval(rescan);
    await hidpp.connect();
    reconcileLogitech();
    if (hidpp.mouseFound) push();
  }, 60000);
});

// ---- tray, start hidden, start at login -------------------------------------------
// StudioRGB keeps running in the tray when its window is closed, so your lighting stays applied.
let tray = null;
let quitting = false;
const ICON = path.join(__dirname, "renderer", "public", "art", "icon.png");

function showWindow() { if (!win) return; win.show(); if (win.isMinimized()) win.restore(); win.focus(); }

function applyLoginItem() {
  // Only meaningful for the installed app (in dev the exe is electron.exe).
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: store.startAtLogin !== false, args: ["--hidden"] });
}

function buildTrayMenu() {
  if (!tray) return;
  const groups = [["builtin", "Signature"], ["nzxt", "From NZXT CAM"], ["user", "Your presets"]];
  const presetItems = groups.flatMap(([src, title]) => {
    const items = presets.list().filter((p) => p.source === src);
    if (!items.length) return [];
    return [{ label: title, enabled: false }, ...items.map((p) => ({
      label: p.name, type: "radio", checked: store.activePreset === p.id,
      click: () => { applyPresetById(p.id); },
    })), { type: "separator" }];
  });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open StudioRGB", click: showWindow },
    { type: "separator" },
    { label: "Presets", submenu: presetItems },
    { label: "Lights off", click: () => { for (const d of allDevices()) Object.assign(getSettings(d.id), { effect: "off" }); store.activePreset = null; save(); push(); buildTrayMenu(); } },
    { label: "Kraken logo clock", type: "checkbox", checked: !!store.kraken.enabled,
      click: async (item) => { store.kraken.enabled = item.checked; save(); item.checked ? await kraken.start() : await kraken.stop(); push(); } },
    { type: "separator" },
    { label: "Start with Windows", type: "checkbox", checked: store.startAtLogin !== false, enabled: app.isPackaged,
      click: (item) => { store.startAtLogin = item.checked; save(); applyLoginItem(); } },
    { label: "Quit StudioRGB", click: () => { quitting = true; app.quit(); } },
  ]));
}

function applyPresetById(presetId, ids) {
  const p = presets.find(presetId);
  if (!p) return;
  const targets = ids?.length ? ids : allDevices().map((d) => d.id);
  for (const id of targets) Object.assign(getSettings(id), p.devices?.[id] ? p.devices[id] : { ...p.settings, enabled: true });
  store.activePreset = presetId;
  save();
  push();
  buildTrayMenu();
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", showWindow);

app.whenReady().then(() => {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip("StudioRGB");
  tray.on("click", showWindow);
  // Wait until presets exist (created in the main whenReady handler above).
  const wait = setInterval(() => { if (presets && kraken) { clearInterval(wait); buildTrayMenu(); applyLoginItem(); } }, 300);
  win?.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
});

app.on("window-all-closed", () => { /* keep running in the tray */ });

app.on("before-quit", () => {
  quitting = true;
  engine?.stop();
  kraken?.close(); // the screen keeps showing the last uploaded image
  via?.disconnect(); // restores the keyboard's own lighting
  hidpp?.disconnect();
  openrgb?.disconnect();
});
