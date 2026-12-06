// Presets ("scenes") apply a look to every device at once.
//  - built-in: hand-made looks with matching artwork in /art
//  - nzxt: imported from NZXT CAM's saved lighting profiles
//  - user: snapshots of the current per-device settings
const fs = require("fs");
const path = require("path");

const BUILTIN = [
  { id: "aurora",    name: "Aurora",    art: "preset-aurora.jpg",    settings: { effect: "flow",     color: "#2dd4bf", color2: "#8b5cf6", speed: 3, brightness: 100 } },
  { id: "synthwave", name: "Synthwave", art: "preset-synthwave.jpg", settings: { effect: "pulse",    color: "#ff2a6d", color2: "#05d9e8", speed: 4, brightness: 100 } },
  { id: "ember",     name: "Ember",     art: "preset-ember.jpg",     settings: { effect: "candle",   color: "#ff5a1f", color2: "#ff1e1e", speed: 4, brightness: 100 } },
  { id: "arctic",    name: "Arctic",    art: "preset-arctic.jpg",    settings: { effect: "gradient", color: "#e0f2fe", color2: "#38bdf8", speed: 5, brightness: 90 } },
  { id: "matrix",    name: "Matrix",    art: "preset-matrix.jpg",    settings: { effect: "chase",    color: "#22ff88", color2: "#003311", speed: 5, brightness: 100 } },
  { id: "sakura",    name: "Sakura",    art: "preset-sakura.jpg",    settings: { effect: "fade",     color: "#ff9ecf", color2: "#ffffff", speed: 2, brightness: 90 } },
  { id: "stealth",   name: "Stealth",   art: "preset-stealth.jpg",   settings: { effect: "static",   color: "#ffffff", color2: "#ffffff", speed: 5, brightness: 18 } },
  { id: "ocean",     name: "Ocean",     art: "preset-ocean.jpg",     settings: { effect: "flow",     color: "#1e40af", color2: "#22d3ee", speed: 2, brightness: 100 } },
  { id: "cyberpunk", name: "Cyberpunk", art: "preset-cyberpunk.jpg", settings: { effect: "chase",    color: "#ff00c8", color2: "#ffe600", speed: 6, brightness: 100 } },
  { id: "spectrum",  name: "Spectrum",  art: "preset-spectrum.jpg",  settings: { effect: "wave",     color: "#ff0000", color2: "#0000ff", speed: 5, brightness: 100 } },
].map((p) => ({ ...p, source: "builtin" }));

// ---- NZXT CAM import -------------------------------------------------------
const CAM_MODE = {
  Fixed: "static", Breathing: "breathing", Fading: "fade", Pulse: "fade", Marquee: "chase", CoveringMarquee: "chase",
  Alternating: "chase", Candle: "candle", SpectrumWave: "wave", SuperRainbow: "rainbow", RainbowFlow: "wave",
  RainbowPulse: "rainbow", Rainbow: "rainbow", TaiChi: "flow", LiquidCooler: "flow", StarryNight: "candle", Loading: "chase",
  Wings: "flow", Snake: "chase", Sync: "pulse",
};
const CAM_SPEED = { slowest: 2, slower: 3, normal: 5, faster: 7, fastest: 9 };

function camPresets() {
  const file = path.join(process.env.APPDATA || "", "NZXT CAM", "DataStorage", "latest", "user", "lightingController.json");
  let data;
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return []; }
  const out = [];
  for (const p of data.profiles || []) {
    const modes = (p.channelSettings || []).map((c) => c.mode).filter((m) => m && m.name === "LEDMode" && m.modeName);
    if (!modes.length) continue;
    // Most common effect across channels wins; colours are the first two distinct ones used.
    const tally = {};
    for (const m of modes) tally[m.modeName] = (tally[m.modeName] || 0) + 1;
    const camMode = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
    // Colours: most-used first, only from channels running the winning effect (CAM keeps stale colours elsewhere).
    const colorCount = {};
    for (const m of modes.filter((m) => m.modeName === camMode)) for (const c of m.ledRgbs || []) colorCount["#" + c.toLowerCase()] = (colorCount["#" + c.toLowerCase()] || 0) + 1;
    const colors = Object.entries(colorCount).sort((a, b) => b[1] - a[1]).map(([c]) => c);
    let effect = CAM_MODE[camMode] || "static";
    if (effect === "static" && colors.length > 1) effect = "gradient";
    if (effect === "fade" && colors.length < 2) effect = "breathing";
    const speedName = modes.find((m) => m.modeName === camMode && m.speed)?.speed;
    out.push({
      id: `nzxt:${p.id}`, name: p.name, source: "nzxt", camMode,
      settings: { effect, color: colors[0] || "#ffffff", color2: colors[1] || colors[0] || "#ffffff",
        speed: CAM_SPEED[speedName] || 5, brightness: Math.round((p.globalBrightness ?? 1) * 100) },
    });
  }
  return out;
}

// ---- user presets ----------------------------------------------------------
class PresetStore {
  constructor(store, save) { this.store = store; this.save = save; this.store.presets ||= []; }

  list() { return [...BUILTIN, ...camPresets(), ...this.store.presets]; }

  find(id) { return this.list().find((p) => p.id === id); }

  saveCurrent(name, deviceSettings) {
    const id = `user:${Date.now()}`;
    const first = Object.values(deviceSettings)[0] || {};
    this.store.presets.push({ id, name, source: "user", settings: { ...first }, devices: JSON.parse(JSON.stringify(deviceSettings)) });
    this.save();
    return id;
  }

  remove(id) { this.store.presets = this.store.presets.filter((p) => p.id !== id); this.save(); }
}

module.exports = { PresetStore, BUILTIN, camPresets };
