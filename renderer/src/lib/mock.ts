// Demo bridge: used when the UI runs in a plain browser (`npm run dev` in renderer/) instead of Electron.
// Lets you work on the UI with no RGB hardware attached. Mirrors the shape of main.js's snapshot().
import type { AppState, Device, Settings, Preset } from "@/lib/rgb"

const EFFECTS: AppState["effectInfo"] = {
  static: { label: "Static", colors: 1, spatial: false, animated: false },
  gradient: { label: "Gradient", colors: 2, spatial: true, animated: false },
  breathing: { label: "Breathing", colors: 1, spatial: false, animated: true },
  fade: { label: "Fade", colors: 2, spatial: false, animated: true },
  flow: { label: "Flow", colors: 2, spatial: true, animated: true },
  pulse: { label: "Pulse", colors: 2, spatial: true, animated: true },
  chase: { label: "Chase", colors: 2, spatial: true, animated: true },
  candle: { label: "Candle", colors: 1, spatial: true, animated: true },
  rainbow: { label: "Rainbow", colors: 0, spatial: false, animated: true },
  wave: { label: "Spectrum", colors: 0, spatial: true, animated: true },
  off: { label: "Off", colors: 0, spatial: false, animated: false },
}

const base: Settings = { enabled: true, effect: "flow", color: "#22d3ee", color2: "#8b5cf6", brightness: 100, speed: 5 }
function caps(perLed: boolean, wireless: boolean, notes: string[] = []): Device["caps"] {
  const effects = Object.fromEntries(Object.entries(EFFECTS).map(([k, v]) => {
    const approx = (v.spatial && !perLed) || (v.animated && wireless)
    return [k, { level: approx ? "approx" : "full", why: approx ? (wireless ? "Wireless link limits animation" : "One colour for the whole device") : "" }]
  })) as Device["caps"]["effects"]
  const n = Object.values(effects).filter((e) => e.level === "approx").length
  return { control: perLed ? "Per-LED" : "Single zone", wireless, perLed, support: n ? (n > 4 ? "basic" : "partial") : "full", effects, notes }
}
const dev = (id: string, name: string, type: string, ledCount: number, wireless = false, modes: string[] = []): Device => ({
  id, name, fullName: name, vendor: "", type, ledCount, backend: "openrgb", modes, settings: { ...base }, caps: caps(ledCount > 1, wireless),
})

const devices: Device[] = [
  dev("kb", "Mechanical Keyboard", "keyboard", 1),
  dev("ram1", "DDR5 Memory #1", "dram", 10),
  dev("ram2", "DDR5 Memory #2", "dram", 10),
  dev("gpu", "Graphics Card", "gpu", 30, false, ["Static", "Breathing", "Rainbow"]),
  dev("strip", "ARGB Cable", "ledstrip", 282),
  dev("fans", "Fan Controller", "ledstrip", 120),
  dev("aio", "AIO Pump Ring", "ledstrip", 24),
  dev("mb", "Motherboard", "motherboard", 2, false, ["Static", "Breathing", "Flashing"]),
  dev("mouse", "Wireless Mouse", "mouse", 8, true),
  dev("mat", "Mousepad", "mousemat", 1, true),
]

const presets: Preset[] = [
  ["aurora", "Aurora", "flow", "#2dd4bf", "#8b5cf6"], ["synthwave", "Synthwave", "pulse", "#ff2a6d", "#05d9e8"],
  ["ember", "Ember", "candle", "#ff5a1f", "#ff1e1e"], ["arctic", "Arctic", "gradient", "#e0f2fe", "#38bdf8"],
  ["matrix", "Matrix", "chase", "#22ff88", "#003311"], ["sakura", "Sakura", "fade", "#ff9ecf", "#ffffff"],
  ["stealth", "Stealth", "static", "#ffffff", "#ffffff"], ["ocean", "Ocean", "flow", "#1e40af", "#22d3ee"],
  ["cyberpunk", "Cyberpunk", "chase", "#ff00c8", "#ffe600"], ["spectrum", "Spectrum", "wave", "#ff0000", "#0000ff"],
].map(([id, name, effect, color, color2]) => ({ id, name, source: "builtin" as const, art: `preset-${id}.jpg`, settings: { effect, color, color2, brightness: 100, speed: 5 } }))

let state: AppState = {
  status: "connected", error: null, host: "127.0.0.1", port: 6742,
  effects: Object.keys(EFFECTS), effectInfo: EFFECTS, presets, activePreset: "aurora",
  backends: { openrgb: "connected", keyboard: "connected", logitech: "connected", lconnect: "disconnected" },
  kraken: { enabled: true, brightness: 100, status: "connected", temp: 31.4, tint: true, face: { c1: "#22d3ee", c2: "#8b5cf6", logo: null, tint: true } },
  devices,
}
const clone = () => structuredClone(state)

export function installMockBridge() {
  if (window.rgb) return
  window.rgb = {
    state: async () => clone(),
    reconnect: async () => clone(),
    update: async (ids, patch) => { state.devices.forEach((d) => ids.includes(d.id) && Object.assign(d.settings, patch)); state.activePreset = null; return clone() },
    hardwareMode: async () => clone(),
    kraken: async (p) => { state.kraken = { ...state.kraken, ...p }; return clone() },
    krakenLogo: async () => clone(),
    setServer: async (cfg) => { state.host = cfg.host; state.port = cfg.port; return clone() },
    applyPreset: async (id) => { const p = presets.find((x) => x.id === id); if (p) state.devices.forEach((d) => Object.assign(d.settings, p.settings, { enabled: true })); state.activePreset = id; return clone() },
    savePreset: async () => clone(),
    deletePreset: async () => clone(),
    saveHardware: async () => devices.map((d) => ({ name: d.name, saved: d.type === "dram", mode: "Static", why: "Can't store lighting" })),
    onState: () => {},
  }
}
