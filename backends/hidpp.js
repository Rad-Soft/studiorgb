// Logitech HID++ 2.0 backend for devices paired to a Lightspeed / POWERPLAY receiver.
// Two kinds of lighting:
//  - "zone":    feature 0x8070 (Color LED Effects), e.g. the POWERPLAY mat logo — a "static" effect per zone.
//  - "per-led": features 0x8071 (RGB Effects) + 0x8081 (per-LED lighting v2), e.g. G502 X Plus and other
//               LIGHTSYNC mice. We claim software control through 0x8071, then set each LED and end the frame.
//               OpenRGB's driver doesn't reach these reliably, so for them this backend is preferred (see main.js).
// Nothing is written to the device's flash.
const HID = require("node-hid");

const SW = 0x0a; // our HID++ software id
const RECEIVERS = [0xc53a, 0xc539, 0xc547]; // POWERPLAY / Lightspeed receivers
const FEATURE_ROOT = 0x0000, FEATURE_NAME = 0x0005, FEATURE_COLOR_LED = 0x8070, FEATURE_RGB_EFFECTS = 0x8071, FEATURE_PER_LED = 0x8081;
const EFFECT_STATIC = 0x0001;

class HIDPPBackend {
  constructor() {
    this.devices = [];
    this.status = "disconnected";
    this.error = null;
    this.h = null;
    this.last = new Map();
  }

  _send(dev, feat, fn, params = []) {
    const buf = new Array(20).fill(0);
    buf[0] = 0x11; buf[1] = dev; buf[2] = feat; buf[3] = (fn << 4) | SW;
    params.forEach((p, i) => (buf[4 + i] = p));
    this.h.write(buf);
  }

  _req(dev, feat, fn, params = [], timeout = 500) {
    this._send(dev, feat, fn, params);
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

  // 0x8081 getInfo(0): bytes 2.. are a bitmap of the LED zones the device has (bit n = zone n).
  _perLedZones(dev, feat) {
    const r = this._req(dev, feat, 0, [0x00]);
    if (!r) return [];
    const zones = [];
    for (let byte = 6; byte < 20; byte++) for (let bit = 0; bit < 8; bit++) if (r[byte] & (1 << bit)) zones.push((byte - 6) * 8 + bit);
    return zones;
  }

  // Take lighting control from the device's onboard effect (as Solaar does). Re-sent periodically because
  // G HUB or a wake-from-sleep can hand it back.
  _claim(d) { try { this._send(d.index, d.rgbFeat, 5, [0x01, 0x03, 0x05]); d.claimedAt = Date.now(); } catch {} }

  async connect() {
    this.disconnect();
    try {
      const iface = HID.devices().find((d) => d.vendorId === 0x046d && RECEIVERS.includes(d.productId) && d.usagePage === 0xff00 && d.usage === 0x02);
      if (!iface) throw new Error("no Logitech receiver");
      this.h = new HID.HID(iface.path);
      this.missed = 0;
      // slot 1 is almost always the mouse; if it didn't answer it was probably asleep (main.js rescans later)
      this.mouseFound = false;
      for (const dev of [1, 2, 3, 4, 5, 6, 7]) { // 1-6 paired devices, 7 = POWERPLAY's "companion chip"
        // wireless devices doze off and take a moment to answer — wait a bit longer and retry once
        // (empty slots never answer, so only the usual mouse/mat slots get the long wait)
        const patient = dev === 1 || dev === 7;
        const ping = this._req(dev, FEATURE_ROOT, 1, [0, 0, 0x5a], patient ? 800 : 250)
          || (patient && this._req(dev, FEATURE_ROOT, 1, [0, 0, 0x5a], 800));
        if (!ping) { if (dev === 1) this.missed = (this.missed || 0) + 1; continue; }
        const name = this._name(dev);
        const isMat = /companion|powerplay/i.test(name);
        const base = {
          id: `hidpp:${iface.productId.toString(16)}:${dev}`, backend: "hidpp", index: dev, hidppName: name,
          name: isMat ? "Logitech POWERPLAY" : name, fullName: isMat ? `Logitech POWERPLAY mat (${name})` : `${name} (Logitech HID++)`,
          vendor: "Logitech", type: isMat ? "mousemat" : /keyboard|tkl|^g\d{3}\s*k/i.test(name) ? "keyboard" : "mouse", modes: [],
        };

        // per-LED (LIGHTSYNC mice etc.)
        const rgbFeat = this._feature(dev, FEATURE_RGB_EFFECTS), perLedFeat = this._feature(dev, FEATURE_PER_LED);
        if (rgbFeat && perLedFeat) {
          let zones = this._perLedZones(dev, perLedFeat);
          if (!zones.length) zones = [0, 1, 2, 3, 4, 5, 6, 7];
          const d = { ...base, kind: "per-led", rgbFeat, perLedFeat, zones, ledCount: zones.length };
          this._claim(d);
          this.devices.push(d);
          if (d.type === "mouse") this.mouseFound = true;
          continue;
        }

        // single "static" effect per zone (POWERPLAY mat logo etc.)
        if (this.skipNames?.some((n) => n.toLowerCase() === name.toLowerCase())) continue;
        const feat = this._feature(dev, FEATURE_COLOR_LED);
        if (!feat) continue;
        const zoneCount = this._req(dev, feat, 0)?.[4] || 0;
        const zoneList = [];
        for (let z = 0; z < zoneCount; z++) {
          const zi = this._req(dev, feat, 1, [z]);
          const count = zi?.[7] || 0;
          for (let e = 0; e < count; e++) {
            const ei = this._req(dev, feat, 2, [z, e]);
            if (ei && ((ei[6] << 8) | ei[7]) === EFFECT_STATIC) { zoneList.push({ zone: z, staticIndex: e }); break; }
          }
        }
        if (!zoneList.length) continue;
        this.devices.push({ ...base, kind: "zone", feat, zones: zoneList, ledCount: 1 });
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
    const key = colors.map((c) => `${c.r | 0},${c.g | 0},${c.b | 0}`).join(";");
    const now = Date.now();
    const prev = this.last.get(dev.id);
    // wireless: ~8 Hz max; unchanged frames are still re-sent every 2 s so a repaint by other software doesn't stick
    if (prev && now - prev.t < 120) return;
    if (prev && prev.key === key && now - prev.t < 2000) return;
    this.last.set(dev.id, { key, t: now });
    try {
      if (dev.kind === "per-led") {
        if (now - (dev.claimedAt || 0) > 10000) this._claim(dev);
        for (let i = 0; i < dev.zones.length; i += 4) {
          const p = [];
          dev.zones.slice(i, i + 4).forEach((z, j) => { const c = colors[(i + j) % colors.length]; p.push(z, c.r | 0, c.g | 0, c.b | 0); });
          this._send(dev.index, dev.perLedFeat, 1, p); // setIndividualRgbZones (4 per message)
        }
        this._send(dev.index, dev.perLedFeat, 7, [0, 0, 0, 0, 0]); // frameEnd
        return;
      }
      const c = colors[0];
      for (const z of dev.zones) this._send(dev.index, dev.feat, 3, [z.zone, z.staticIndex, c.r | 0, c.g | 0, c.b | 0]); // setZoneEffect, not persisted
    } catch (e) { this.lastError = e.message; }
  }

  disconnect() {
    try { this.h?.close(); } catch {}
    this.h = null;
    this.devices = [];
    this.status = "disconnected";
  }
}

module.exports = { HIDPPBackend };
