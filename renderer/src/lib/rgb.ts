// Types for the Electron bridge (preload.js) and the effect preview maths (mirrors engine.js, minus LED gamma).

export type Level = "full" | "approx" | "none"
export interface Settings { enabled: boolean; effect: string; color: string; color2: string; brightness: number; speed: number }
export interface Caps {
  control: string; wireless: boolean; perLed: boolean; support: "full" | "partial" | "basic"
  effects: Record<string, { level: Level; why: string }>; notes: string[]
}
export interface Device {
  id: string; name: string; fullName: string; vendor: string; type: string; ledCount: number
  backend: string; modes: string[]; settings: Settings; caps: Caps
}
export interface EffectInfo { label: string; colors: number; spatial: boolean; animated: boolean }
export interface Preset { id: string; name: string; source: "builtin" | "nzxt" | "user"; art?: string; camMode?: string; settings: Omit<Settings, "enabled"> }
export interface KrakenFace { c1: string; c2: string; logo: string | null; tint: boolean }
export interface KrakenState { enabled: boolean; brightness: number; logo?: string | null; tint?: boolean; status?: string; error?: string; temp?: number | null; face?: KrakenFace }
export interface AppState {
  status: string; error: string | null; host: string; port: number
  effects: string[]; effectInfo: Record<string, EffectInfo>
  presets: Preset[]; activePreset: string | null
  backends: Record<string, string>
  kraken: KrakenState
  devices: Device[]
}

interface Bridge {
  state(): Promise<AppState>
  reconnect(cfg?: { host: string; port: number }): Promise<AppState>
  update(ids: string[], patch: Partial<Settings>): Promise<AppState>
  hardwareMode(id: string, mode: string): Promise<AppState>
  kraken(patch: Partial<KrakenState>): Promise<AppState>
  /** "pick" opens a file chooser, "reset" restores the default mark, or pass a dropped file's bytes */
  krakenLogo(action: "pick" | "reset" | { name: string; data: string }): Promise<AppState>
  setServer(cfg: { host: string; port: number }): Promise<AppState>
  saveHardware(): Promise<{ name: string; saved: boolean; mode?: string; why?: string }[]>
  applyPreset(id: string, ids?: string[]): Promise<AppState>
  savePreset(name: string): Promise<AppState>
  deletePreset(id: string): Promise<AppState>
  onState(fn: (s: AppState) => void): void
}
declare global { interface Window { rgb: Bridge } }
export const rgb = () => window.rgb

// ---- preview maths -------------------------------------------------------------
type RGB = { r: number; g: number; b: number }
const hex = (h: string): RGB => { const n = parseInt(h.replace("#", ""), 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 } }
const mix = (a: RGB, b: RGB, k: number): RGB => ({ r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k })
const scale = (c: RGB, k: number): RGB => ({ r: c.r * k, g: c.g * k, b: c.b * k })
function hsv(h: number): RGB {
  h = ((h % 1) + 1) % 1
  const i = Math.floor(h * 6), f = h * 6 - i, q = 1 - f
  const v = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][i % 6]
  return { r: v[0] * 255, g: v[1] * 255, b: v[2] * 255 }
}

export function previewColor(s: Pick<Settings, "effect" | "color" | "color2" | "speed" | "brightness">, x: number, i: number, t: number, single = false): string {
  const sp = (s.speed ?? 5) / 5, c1 = hex(s.color), c2 = hex(s.color2 || s.color)
  if (single) x = (t * sp * 0.08) % 1
  let c: RGB
  switch (s.effect) {
    case "off": c = { r: 0, g: 0, b: 0 }; break
    case "breathing": c = scale(c1, 0.08 + 0.92 * (0.5 - 0.5 * Math.cos(t * sp * 2))); break
    case "fade": c = mix(c1, c2, 0.5 - 0.5 * Math.cos(t * sp * 1.2)); break
    case "gradient": c = single ? mix(c1, c2, 0.5) : mix(c1, c2, x); break
    case "flow": c = mix(c1, c2, 0.5 - 0.5 * Math.cos((x - t * sp * 0.12) * Math.PI * 2)); break
    case "pulse": c = mix(c1, c2, 0.5 - 0.5 * Math.cos((x * 2 - t * sp * 0.5) * Math.PI * 2)); break
    case "chase": { const seg = (((x * (single ? 1 : 6) - t * sp * 0.6) % 1) + 1) % 1; c = seg < 0.5 ? c1 : c2; break }
    case "candle": { const n = 0.55 + 0.25 * Math.sin(t * 7.3 * sp + i * 1.7) + 0.15 * Math.sin(t * 13.1 * sp + i * 4.1); c = scale(c1, Math.max(0.15, Math.min(1, n))); break }
    case "rainbow": c = hsv(t * sp * 0.1); break
    case "wave": c = hsv(x - t * sp * 0.15); break
    default: c = c1
  }
  const b = (s.brightness ?? 100) / 100
  return `rgb(${(c.r * b) | 0},${(c.g * b) | 0},${(c.b * b) | 0})`
}

export const SWATCHES = ["#ff0000", "#ff5a00", "#ffc800", "#00ff00", "#00ffff", "#0000ff", "#7c3aed", "#ff00ff", "#ffffff", "#ffb070", "#00ff80", "#ff0060"]
