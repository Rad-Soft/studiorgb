// Logitech HID++ 2.0 backend for lights OpenRGB doesn't see — currently the POWERPLAY mat's logo.
// The mat shows up on the POWERPLAY/Lightspeed receiver (046D:C53A) as a paired device
// ("Candy companion chip") with feature 0x8070 (Color LED Effects).
// Colours are set with setZoneEffect using the "static" effect, never saved to the mat's flash.
const HID = require("node-hid");

const SW = 0x0a; // our HID++ software id
const RECEIVERS = [0xc53a, 0xc539, 0xc547]; // POWERPLAY / Lightspeed receivers
const FEATURE_ROOT = 0x0000, FEATURE_NAME = 0x0005, FEATURE_COLOR_LED = 0x8070;
const EFFECT_STATIC = 0x0001;

class HIDPPBackend {
  constructor() {
    this.devices = [];
    this.status = "disconnected";
    this.error = null;
    this.h = null;
    this.last = new Map();
  }

  _req(dev, feat, fn, params = [], timeout = 500) {
    const buf = new Array(20).fill(0);
    buf[0] = 0x11; buf[1] = dev; buf[2] = feat; buf[3] = (fn << 4) | SW;
    params.forEach((p, i) => (buf[4 + i] = p));
    this.h.write(buf);
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const r = this.h.readTimeout(Math.max(1, end - Date.now()));
      if (!r.length || r[1] !== dev) continue;
      if (r[0] === 0x11 && r[2] === feat && r[3] === ((fn << 4) | SW)) return r;
      if ((r[0] === 0x11 && r[2] === 0xff) || (r[0] === 0x10 && r[2] === 0x8f)) return null;
    }
    return null;
  }

  _feature(dev, id) { const r = this._req(dev, FEATURE_ROOT, 0, [id >> 8, id & 0xff]); return r && r[4] ? r[4] : 0; }

  _name(dev) {
    const f = this._feature(dev, FEATURE_NAME);
    if (!f) return "";
    const len = this._req(dev, f, 0)?.[4] || 0;
    let s = "";
    while (s.length < len) {
      const r = this._req(dev, f, 1, [s.length]);
      if (!r) break;
      const chunk = Buffer.from(r.slice(4, 20)).toString("latin1").replace(/\0.*$/, "");
      if (!chunk) break;
      s += chunk;
    }
    return s.slice(0, len);
  }

  async connect() {
    this.disconnect();
    try {
      const iface = HID.devices().find((d) => d.vendorId === 0x046d && RECEIVERS.includes(d.productId) && d.usagePage === 0xff00 && d.usage === 0x02);
      if (!iface) throw new Error("no Logitech receiver");
      this.h = new HID.HID(iface.path);
      // Every paired slot (1-6 = devices, 7 = POWERPLAY's built-in "companion chip"). Devices OpenRGB already
      // drives are dropped later in main.js (see skipNames) so nothing is driven twice.
      for (const dev of [1, 2, 3, 4, 5, 6, 7]) {
        const ping = this._req(dev, FEATURE_ROOT, 1, [0, 0, 0x5a], 300);
        if (!ping) continue;
        const name = this._name(dev);
        if (this.skipNames?.some((n) => n.toLowerCase() === name.toLowerCase())) continue;
        const feat = this._feature(dev, FEATURE_COLOR_LED);
        if (!feat) continue;
        const zones = this._req(dev, feat, 0)?.[4] || 0;
        const zoneList = [];
        for (let z = 0; z < zones; z++) {
          const zi = this._req(dev, feat, 1, [z]);
          const count = zi?.[7] || 0;
          for (let e = 0; e < count; e++) {
            const ei = this._req(dev, feat, 2, [z, e]);
            if (ei && ((ei[6] << 8) | ei[7]) === EFFECT_STATIC) { zoneList.push({ zone: z, staticIndex: e }); break; }
          }
        }
        if (!zoneList.length) continue;
        const isMat = /companion|powerplay/i.test(name);
        this.devices.push({
          id: `hidpp:${iface.productId.toString(16)}:${dev}`, backend: "hidpp", index: dev, feat, zones: zoneList,
          name: isMat ? "Logitech POWERPLAY" : `Logitech ${name}`, fullName: isMat ? `Logitech POWERPLAY mat (${name})` : `Logitech ${name} (HID++)`,
          vendor: "Logitech", type: isMat ? "mousemat" : /keyboard|^g\d{3}\s*k|tkl/i.test(name) ? "keyboard" : "mouse", ledCount: 1, modes: [],
        });
      }
      this.status = "connected";
    } catch (e) {
      this.status = "error";
      this.lastError = e.message;
    }
    return this.status;
  }

  write(dev, colors) {
    if (!this.h) return;
    const c = colors[0];
    const key = `${c.r | 0},${c.g | 0},${c.b | 0}`;
    const now = Date.now();
    const prev = this.last.get(dev.id);
    if (prev && (prev.key === key || now - prev.t < 120)) return; // wireless: only on change, ~8 Hz max
    this.last.set(dev.id, { key, t: now });
    for (const z of dev.zones) {
      const buf = new Array(20).fill(0);
      buf[0] = 0x11; buf[1] = dev.index; buf[2] = dev.feat; buf[3] = (3 << 4) | SW; // setZoneEffect
      buf[4] = z.zone; buf[5] = z.staticIndex; buf[6] = c.r | 0; buf[7] = c.g | 0; buf[8] = c.b | 0;
      buf[16] = 0; // don't persist to flash
      try { this.h.write(buf); } catch (e) { this.lastError = e.message; }
    }
  }

  disconnect() {
    try { this.h?.close(); } catch {}
    this.h = null;
    this.devices = [];
    this.status = "disconnected";
  }
}

module.exports = { HIDPPBackend };
