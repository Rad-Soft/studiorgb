// Effect engine: computes per-LED colours for every device each frame and pushes them to OpenRGB.

// Effect catalogue. `colors` = how many colours it uses; `spatial` = looks different across LEDs
// (on single-LED devices spatial effects play over time instead, so they still animate).
const EFFECT_INFO = {
  static:    { label: "Static",    colors: 1, spatial: false, animated: false },
  gradient:  { label: "Gradient",  colors: 2, spatial: true,  animated: false },
  breathing: { label: "Breathing", colors: 1, spatial: false, animated: true },
  fade:      { label: "Fade",      colors: 2, spatial: false, animated: true },
  flow:      { label: "Flow",      colors: 2, spatial: true,  animated: true },
  pulse:     { label: "Pulse",     colors: 2, spatial: true,  animated: true },
  chase:     { label: "Chase",     colors: 2, spatial: true,  animated: true },
  candle:    { label: "Candle",    colors: 1, spatial: true,  animated: true },
  rainbow:   { label: "Rainbow",   colors: 0, spatial: false, animated: true },
  wave:      { label: "Spectrum",  colors: 0, spatial: true,  animated: true },
  off:       { label: "Off",       colors: 0, spatial: false, animated: false },
};
const EFFECTS = Object.keys(EFFECT_INFO);
const STATIC_EFFECTS = new Set(Object.keys(EFFECT_INFO).filter((k) => !EFFECT_INFO[k].animated));

function hexToRgb(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function hsv(h, s = 1, v = 1) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
  return { r: r * 255, g: g * 255, b: b * 255 };
}

const scale = (c, k) => ({ r: c.r * k, g: c.g * k, b: c.b * k });
const mix = (a, b, k) => ({ r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k });

// LEDs are linear: a value of 64 looks ~half as bright as 255, while on a monitor it looks nearly black.
// Gamma-correct so LED colours match what the colour picker shows (and #ff0040 isn't pink).
const GAMMA = 2.2;
const LUT = Array.from({ length: 256 }, (_, i) => Math.round(255 * Math.pow(i / 255, GAMMA)));
const gamma = (c) => ({ r: LUT[Math.max(0, Math.min(255, c.r | 0))], g: LUT[Math.max(0, Math.min(255, c.g | 0))], b: LUT[Math.max(0, Math.min(255, c.b | 0))] });

// s = { effect, color, color2, brightness (0-100), speed (1-10) }
function render(s, ledCount, t) {
  const bri = (s.brightness ?? 100) / 100;
  const sp = (s.speed ?? 5) / 5;
  const c1 = hexToRgb(s.color || "#ff0040");
  const c2 = hexToRgb(s.color2 || "#0040ff");
  const out = new Array(ledCount);
  const single = ledCount <= 1;
  for (let i = 0; i < ledCount; i++) {
    // Position along the device 0..1. Single-LED devices sweep through the pattern over time instead.
    const x = single ? ((t * sp * 0.08) % 1) : i / ledCount;
    let c;
    switch (s.effect) {
      case "off": c = { r: 0, g: 0, b: 0 }; break;
      case "breathing": c = scale(c1, 0.08 + 0.92 * (0.5 - 0.5 * Math.cos(t * sp * 2))); break;
      case "fade": c = mix(c1, c2, 0.5 - 0.5 * Math.cos(t * sp * 1.2)); break;
      case "gradient": c = single ? mix(c1, c2, 0.5) : mix(c1, c2, x); break;
      case "flow": c = mix(c1, c2, 0.5 - 0.5 * Math.cos((x - t * sp * 0.12) * Math.PI * 2)); break;
      case "pulse": c = mix(c1, c2, 0.5 - 0.5 * Math.cos((x * 2 - t * sp * 0.5) * Math.PI * 2)); break;
      case "chase": {
        // marquee: blocks of colour 1 travelling over colour 2
        const seg = ((x * (single ? 1 : 6) - t * sp * 0.6) % 1 + 1) % 1;
        c = seg < 0.5 ? c1 : c2; break;
      }
      case "candle": {
        const n = 0.55 + 0.25 * Math.sin(t * 7.3 * sp + i * 1.7) + 0.15 * Math.sin(t * 13.1 * sp + i * 4.1) + 0.05 * Math.sin(t * 29.7 + i);
        c = scale(c1, Math.max(0.15, Math.min(1, n))); break;
      }
      case "rainbow": c = hsv(t * sp * 0.1); break;
      case "wave": c = hsv(x - t * sp * 0.15); break;
      default: c = c1;
    }
    out[i] = gamma(scale(c, bri));
  }
  return out;
}

class Engine {
  constructor(backends, getSettings) {
    this.backends = backends; // { openrgb, via }
    this.getSettings = getSettings;
    this.timer = null;
    this.lastStatic = new Map();
    this.released = new Set();
    this.lastWrite = new Map();
  }

  devices() {
    return Object.values(this.backends).flatMap((b) => (b.status === "connected" ? b.devices : []));
  }

  start(fps = 30) {
    const t0 = Date.now();
    this.timer = setInterval(() => {
      const t = (Date.now() - t0) / 1000;
      for (const dev of this.devices()) {
        const backend = this.backends[dev.backend];
        const s = this.getSettings(dev.id);
        if (!s || s.enabled === false) {
          // Hand devices that support it back to their own lighting when switched off in StudioRGB.
          if (!this.released.has(dev.id)) { backend.release?.(dev.id); this.released.add(dev.id); this.lastStatic.delete(dev.id); }
          continue;
        }
        this.released.delete(dev.id);
        // Static colours only need re-sending occasionally.
        if (STATIC_EFFECTS.has(s.effect)) {
          const key = JSON.stringify(s);
          const prev = this.lastStatic.get(dev.id);
          // Mice/headsets (wireless, and G HUB may also touch them): send only when the setting changes,
          // so a periodic refresh can't fight another app and cause flashing.
          // (every 10 s for them — enough to win back the device if G HUB repaints it, rare enough not to flicker)
          const refreshMs = dev.type === "mouse" || dev.type === "headset" ? 10000 : 1000;
          if (prev && prev.key === key && Date.now() - prev.t < refreshMs) continue;
          this.lastStatic.set(dev.id, { key, t: Date.now() });
        } else {
          this.lastStatic.delete(dev.id);
          // Wireless mice/headsets choke on 30 fps over their radio link — cap them at ~8 fps.
          if (dev.type === "mouse" || dev.type === "headset") {
            const last = this.lastWrite.get(dev.id) || 0;
            if (Date.now() - last < 120) continue;
            this.lastWrite.set(dev.id, Date.now());
          }
        }
        // Backends that run effects in hardware get the settings and the gamma-corrected base colour too.
        const extra = backend.wantsSettings ? { ...s, colorGamma: render({ ...s, effect: "static", brightness: 100 }, 1, 0)[0] } : undefined;
        backend.write(dev, render(s, dev.ledCount, t), extra);
      }
    }, 1000 / fps);
  }

  stop() { clearInterval(this.timer); this.timer = null; }
}

module.exports = { Engine, EFFECTS, EFFECT_INFO, render };
