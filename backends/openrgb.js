// OpenRGB SDK backend — talks to any OpenRGB server (default 127.0.0.1:6742).
const { Client } = require("openrgb-sdk");

const TYPE_NAMES = [
  "motherboard", "dram", "gpu", "cooler", "ledstrip", "keyboard", "mouse", "mousemat",
  "headset", "headset-stand", "gamepad", "light", "speaker", "virtual", "storage", "case",
  "microphone", "accessory", "keypad",
];

class OpenRGBBackend {
  constructor({ host = "127.0.0.1", port = 6742 } = {}) {
    this.host = host;
    this.port = port;
    this.client = null;
    this.devices = []; // { id, index, name, type, ledCount, modes, directIndex }
    this.status = "disconnected";
    this.error = null;
    this.customModeSet = new Map(); // device index -> when Direct mode was last asserted
    this.wantsSettings = true; // engine passes device settings to write()
  }

  async connect() {
    this.customModeSet.clear();
    try {
      if (this.client) try { this.client.disconnect(); } catch {}
      this.client = new Client("StudioRGB", this.port, this.host);
      this.client.on?.("error", () => { this.status = "error"; });
      this.client.on?.("disconnect", () => { this.status = "disconnected"; });
      await this.client.connect(2000);
      await this.refresh();
      this.status = "connected";
      this.error = null;
    } catch (e) {
      this.status = "error";
      this.error = `Can't reach OpenRGB at ${this.host}:${this.port} (${e.message || e}). Start OpenRGB with "SDK Server" enabled.`;
      this.devices = [];
    }
    return this.status;
  }

  async refresh() {
    const n = await this.client.getControllerCount();
    const list = [];
    for (let i = 0; i < n; i++) {
      const d = await this.client.getControllerData(i);
      const ledCount = d.leds.length;
      if (!ledCount) continue;
      list.push({
        // Stable id: name + serial (or bus location). OpenRGB's list index changes whenever a device appears or
        // disappears, so it must not be part of the id — otherwise settings jump to the wrong device.
        id: `orgb:${d.name}:${d.serial || d.location}`,
        index: i,
        backend: "openrgb",
        name: d.name,
        vendor: d.vendor,
        type: TYPE_NAMES[d.type] || "accessory",
        ledCount,
        modes: d.modes.map((m) => m.name),
        directIndex: d.modes.findIndex((m) => /direct|custom/i.test(m.name)),
        firstZone: d.zones.find((z) => z.ledsCount)?.name || "",
        description: d.description,
        // hardware Static mode with its own colour (used for wireless mice/mats so they don't flash)
        hwStaticId: ["mouse", "mousemat"].includes(TYPE_NAMES[d.type])
          ? d.modes.find((m) => /^static$/i.test(m.name) && m.flags & 64)?.id ?? null : null,
      });
    }
    // OpenRGB can register one Logitech wireless mouse twice (generic "Lightspeed" receiver path + HID++ path).
    // Driving both makes them overwrite each other and the mouse flashes, so keep only the richer one.
    const lightspeedDupes = list.filter((d) => d.description === "Logitech Wireless Lightspeed Device"
      && list.some((o) => o !== d && o.name === d.name && o.ledCount > d.ledCount));
    for (const d of lightspeedDupes) list.splice(list.indexOf(d), 1);

    // Short display names; the full name stays available as fullName.
    for (const d of list) {
      d.fullName = d.name;
      d.name = d.name
        .replace(/^ASUS ROG \w+ GeForce (RTX \d+).*/i, "ASUS $1")
        .replace(/^MSI MAG (\w+) TOMAHAWK.*/i, "MSI $1 Tomahawk")
        .replace(/Kraken \d{4} ELITE Series RGB/i, "Kraken Elite")
        .replace(/Vengeance RGB (DDR\d)/i, "Vengeance $1")
        .replace(/Strimer L Connect/i, "Strimer Plus");
    }
    // Tell same-named devices apart: by a meaningful zone name if they differ, otherwise number them.
    const groups = {};
    for (const d of list) (groups[d.name] ||= []).push(d);
    for (const g of Object.values(groups)) {
      if (g.length < 2) continue;
      const zones = g.map((d) => d.firstZone);
      const useZone = new Set(zones).size === g.length && !zones.some((z) => /channel/i.test(z));
      g.forEach((d, i) => { d.name = useZone ? `${d.name} · ${d.firstZone.replace(/ ?Zone$/i, "")}` : `${d.name} #${i + 1}`; });
    }
    this.devices = list;
  }

  // colors: array of {r,g,b}, length === ledCount (or 1 => fill); s = device settings (engine passes them).
  write(dev, colors, s) {
    if (this.status !== "connected") return;
    try {
      // Wireless mice/mats: "Direct" mode expects a constant stream, and Logitech firmware falls back to its own
      // effect when it stops — then G HUB repaints, and the two take turns (= flashing). For a still colour, use the
      // device's hardware Static mode instead, which it holds by itself.
      if (dev.hwStaticId != null && s && (s.effect === "static" || s.effect === "off")) {
        const c = colors[0];
        const key = `${c.r | 0},${c.g | 0},${c.b | 0}`;
        // send on change, and re-assert every 10 s in case G HUB (or anything else) repainted it
        if (dev.hwStaticKey !== key || Date.now() - (dev.hwStaticT || 0) > 10000) {
          dev.hwStaticKey = key;
          dev.hwStaticT = Date.now();
          this.customModeSet.delete(dev.index);
          this.client.updateMode(dev.index, { id: dev.hwStaticId, colors: [{ red: c.r | 0, green: c.g | 0, blue: c.b | 0 }] }).catch(() => {});
        }
        return;
      }
      dev.hwStaticKey = null;
      // Re-assert Direct mode every few seconds: other software (G HUB, vendor apps, a hardware-mode change)
      // can switch the device away, and then per-LED updates are silently ignored.
      const last = this.customModeSet.get?.(dev.index) ?? 0;
      if (Date.now() - last > 5000) {
        this.client.setCustomMode(dev.index);
        this.customModeSet.set(dev.index, Date.now());
      }
      const out = colors.length === dev.ledCount
        ? colors
        : Array.from({ length: dev.ledCount }, (_, i) => colors[i % colors.length]);
      this.client.updateLeds(dev.index, out.map((c) => ({ red: c.r | 0, green: c.g | 0, blue: c.b | 0 })));
    } catch (e) {
      this.status = "error";
      this.error = e.message;
    }
  }

  // Hand the device back to a built-in hardware effect (runs on the device itself).
  async setHardwareMode(dev, modeName) {
    const idx = dev.modes.indexOf(modeName);
    if (idx < 0) return;
    this.customModeSet.delete(dev.index);
    await this.client.updateMode(dev.index, idx);
  }

  // Store a look in the device's own memory so it shows from power-on (before Windows/StudioRGB start).
  // Only devices whose modes carry OpenRGB's save flags can do this (e.g. Corsair DDR5, MSI boards).
  // s = StudioRGB settings; colors = gamma-corrected {r,g,b} for colour 1 and 2.
  async saveToHardware(dev, s, colors) {
    const MANUAL = 256, AUTO = 512, MODE_COLOR = 64, PER_LED = 32, HAS_SPEED = 1;
    const d = await this.client.getControllerData(dev.index);
    const savable = d.modes.filter((m) => m.flags & (MANUAL | AUTO));
    if (!savable.length) return { saved: false, why: "This device can't store lighting in its own memory" };
    const wants = {
      static: ["Static", "Custom", "Direct"], gradient: ["Custom", "Static"], candle: ["Static", "Custom"],
      breathing: ["Breathing", "Color Pulse"], fade: ["Color Shift", "Breathing", "Color Pulse"],
      pulse: ["Color Wave", "Color Shift", "Breathing"], chase: ["Color Wave", "Marquee", "Static"],
      flow: ["Color Wave", "Rainbow Wave", "Static"], rainbow: ["Spectrum Cycle", "Rainbow Wave", "Rainbow"],
      wave: ["Rainbow Wave", "Rainbow", "Spectrum Cycle"], off: ["Off", "Static"],
    }[s.effect] || ["Static"];
    const mode = wants.map((n) => savable.find((m) => m.name.toLowerCase() === n.toLowerCase())).find(Boolean)
      || savable.find((m) => /static|custom/i.test(m.name)) || savable[0];
    const off = s.effect === "off";
    const col = (c) => (off ? { red: 0, green: 0, blue: 0 } : { red: c.r | 0, green: c.g | 0, blue: c.b | 0 });
    const input = { id: mode.id };
    if (mode.flags & MODE_COLOR) input.colors = Array.from({ length: Math.max(1, mode.colorMin || 1, Math.min(2, mode.colorMax || 1)) }, (_, i) => col(colors[i] || colors[0]));
    if (mode.flags & HAS_SPEED && mode.speedMax !== undefined) {
      const k = ((s.speed ?? 5) - 1) / 9, lo = mode.speedMin, hi = mode.speedMax;
      input.speed = Math.round(lo + (hi - lo) * k);
    }
    if (mode.flags & PER_LED) input.colorMode = 1; // per-LED colours
    await (mode.flags & MANUAL ? this.client.saveMode(dev.index, input) : this.client.updateMode(dev.index, input));
    if (mode.flags & PER_LED) {
      // fill the LEDs (a gradient for gradient, otherwise colour 1), then save again so the colours stick
      const leds = Array.from({ length: dev.ledCount }, (_, i) => {
        if (s.effect !== "gradient" || dev.ledCount < 2) return col(colors[0]);
        const k = i / (dev.ledCount - 1), a = colors[0], b = colors[1] || colors[0];
        return col({ r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k });
      });
      this.client.updateLeds(dev.index, leds);
      await new Promise((r) => setTimeout(r, 150));
      if (mode.flags & MANUAL) await this.client.saveMode(dev.index, { id: mode.id });
    }
    // hand control back to StudioRGB's live engine (Direct mode isn't a saved mode, so this doesn't overwrite)
    this.customModeSet.delete(dev.index);
    return { saved: true, mode: mode.name };
  }

  disconnect() {
    try { this.client?.disconnect(); } catch {}
    this.status = "disconnected";
  }
}

module.exports = { OpenRGBBackend };
