// VIA keyboard backend — any QMK/VIA keyboard with RGB (raw HID: usage page 0xFF60, usage 0x61).
// Detection is by protocol, not by a list of IDs: the keyboard must answer VIA's protocol-version query and
// expose a lighting channel (RGB Matrix, or RGB Light on older boards).
// StudioRGB drives the "Solid Color" effect live; nothing is written to EEPROM unless you use
// "Save as power-on look", and the original effect/colour is restored when StudioRGB disconnects.
const HID = require("node-hid");

const CMD_PROTOCOL = 0x01, CMD_SET = 0x07, CMD_GET = 0x08, CMD_SAVE = 0x09;
const CH_RGBLIGHT = 2, CH_RGB_MATRIX = 3;
const V_BRIGHTNESS = 1, V_EFFECT = 2, V_SPEED = 3, V_COLOR = 4;
const EFFECT_SOLID = 1; // "Solid Color" is effect 1 on both RGB Matrix and RGB Light

function rgbToHsv({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h / 6) + 1) % 1, s: max ? d / max : 0, v: max };
}

const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();

class VIABackend {
  constructor() {
    this.devices = [];
    this.status = "disconnected";
    this.error = null;
    this.handles = new Map(); // id -> { hid, ch, original, last, t }
  }

  async connect() {
    this.disconnect();
    const found = HID.devices().filter((d) => d.usagePage === 0xff60 && d.usage === 0x61);
    for (const info of found) {
      const id = `via:${info.vendorId.toString(16)}:${info.productId.toString(16)}`;
      if (this.handles.has(id)) continue;
      let hid;
      try {
        hid = new HID.HID(info.path);
        const h = { hid, last: null, t: 0 };
        const pv = this._xfer(h, [CMD_PROTOCOL]);
        if (!pv.length || pv[0] !== CMD_PROTOCOL) { hid.close(); continue; } // not a VIA keyboard
        // pick the lighting channel the firmware actually handles (0xFF in byte 0 = unhandled)
        const ch = [CH_RGB_MATRIX, CH_RGBLIGHT].find((c) => { const r = this._xfer(h, [CMD_GET, c, V_BRIGHTNESS]); return r.length && r[0] !== 0xff; });
        if (!ch) { hid.close(); continue; } // VIA but no RGB
        h.ch = ch;
        const get = (v) => this._xfer(h, [CMD_GET, ch, v]);
        const b = get(V_BRIGHTNESS), e = get(V_EFFECT), s = get(V_SPEED), c = get(V_COLOR);
        h.original = { brightness: b[3], effect: e[3], speed: s[3], h: c[3], s: c[4] };
        this.handles.set(id, h);
        const name = clean(`${clean(info.manufacturer)} ${clean(info.product)}`) || "VIA keyboard";
        this.devices.push({
          id, backend: "via", name, fullName: `${name} (VIA ${ch === CH_RGB_MATRIX ? "RGB Matrix" : "RGB Light"})`,
          vendor: clean(info.manufacturer) || "VIA", type: "keyboard", ledCount: 1, modes: [],
        });
      } catch (err) {
        try { hid?.close(); } catch {}
        this.error = `Couldn't open ${clean(info.product) || "keyboard"}: ${err.message}`;
      }
    }
    this.status = "connected";
    return this.status;
  }

  _xfer(h, bytes) {
    const buf = new Array(33).fill(0);
    bytes.forEach((b, i) => (buf[i + 1] = b)); // buf[0] = report id 0
    h.hid.write(buf);
    return h.hid.readTimeout(250);
  }

  write(dev, colors) {
    const h = this.handles.get(dev.id);
    if (!h) return;
    const { h: hue, s, v } = rgbToHsv(colors[0]);
    const val = [Math.round(hue * 255), Math.round(s * 255), Math.round(v * 255)];
    const key = val.join(",");
    const now = Date.now();
    if (h.last === key || now - h.t < 50) return; // ~20 Hz max, only on change
    try {
      if (!h.solid) { this._xfer(h, [CMD_SET, h.ch, V_EFFECT, EFFECT_SOLID]); h.solid = true; }
      this._xfer(h, [CMD_SET, h.ch, V_COLOR, val[0], val[1]]);
      this._xfer(h, [CMD_SET, h.ch, V_BRIGHTNESS, val[2]]);
      h.last = key; h.t = now;
    } catch (err) {
      this.error = `Keyboard write failed: ${err.message}`;
    }
  }

  // Store a solid colour in the keyboard's EEPROM so it shows from power-on. After this, "original" is the
  // saved look, so closing StudioRGB leaves the keyboard on it instead of the old one.
  saveToHardware(dev, color) {
    const h = this.handles.get(dev.id);
    if (!h) return { saved: false, why: "Keyboard not connected" };
    const { h: hue, s, v } = rgbToHsv(color);
    const val = [Math.round(hue * 255), Math.round(s * 255), Math.round(v * 255)];
    this._xfer(h, [CMD_SET, h.ch, V_EFFECT, EFFECT_SOLID]);
    this._xfer(h, [CMD_SET, h.ch, V_COLOR, val[0], val[1]]);
    this._xfer(h, [CMD_SET, h.ch, V_BRIGHTNESS, val[2]]);
    this._xfer(h, [CMD_SAVE, h.ch]);
    h.original = { ...h.original, effect: EFFECT_SOLID, h: val[0], s: val[1], brightness: val[2] };
    h.solid = true; h.last = null;
    return { saved: true, mode: "Solid colour" };
  }

  // Put the keyboard back the way it was (its own effect takes over again).
  release(id) {
    const h = this.handles.get(id);
    if (!h?.original) return;
    const o = h.original;
    try {
      this._xfer(h, [CMD_SET, h.ch, V_EFFECT, o.effect]);
      this._xfer(h, [CMD_SET, h.ch, V_COLOR, o.h, o.s]);
      this._xfer(h, [CMD_SET, h.ch, V_SPEED, o.speed]);
      this._xfer(h, [CMD_SET, h.ch, V_BRIGHTNESS, o.brightness]);
    } catch {}
    h.solid = false; h.last = null;
  }

  disconnect() {
    for (const [id, h] of this.handles) { this.release(id); try { h.hid.close(); } catch {} }
    this.handles.clear();
    this.devices = [];
    this.status = "disconnected";
  }
}

module.exports = { VIABackend };
