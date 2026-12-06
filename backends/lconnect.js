// Lian Li wireless Strimer backend, via L-Connect 3's local service API (http://127.0.0.1:11021).
// Only the background service ("LConnectService") needs to run — not the L-Connect window.
// Endpoints: POST /?action=SyncControllerList, POST /?action=Device&devicePath=<base64>&type=<command>.
//
// Wireless hardware is slow (radio link), so this backend only sends when the colour changes,
// at most ~3 times a second, and uses the Strimer's own "Rainbow"/"Breathing" for animated effects.
const http = require("http");

const PORT = 11021;
const STATIC = 3, RAINBOW = 1, BREATHING = 4, WAVE = 2; // StrSingleEffect ids from L-Connect's profile
const RF_SPEED = { 1: 7, 2: 7, 3: 6, 4: 6, 5: 5, 6: 5, 7: 4, 8: 4, 9: 3, 10: 3 }; // our 1-10 -> RF (7 slow .. 3 fast)

function call(action, query = {}, body) {
  const qs = new URLSearchParams({ action, ...query }).toString();
  const data = body === undefined ? "" : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: PORT, path: `/?${qs}`, method: "POST", // the service only answers POST, even for reads
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) }, timeout: 5000 },
      (res) => {
        let buf = "";
        res.on("data", (c) => (buf += c));
        res.on("end", () => { try { resolve(buf ? JSON.parse(buf) : null); } catch { resolve(buf); } });
      });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("L-Connect service timed out")));
    req.end(data);
  });
}

const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const argb = ({ r, g, b }) => ({ A: 255, R: r | 0, G: g | 0, B: b | 0, ScA: 1, ScR: lin(r), ScG: lin(g), ScB: lin(b) });

class LConnectBackend {
  constructor() {
    this.devices = [];
    this.status = "disconnected";
    this.error = null;
    this.path = null;
    this.last = new Map();
    this.busy = false;
    this.wantsSettings = true;
  }

  async connect() {
    try {
      const list = await call("SyncControllerList");
      const paths = Array.isArray(list) ? list : Object.keys(list || {}); // service returns { path: handle }
      const path = paths.find((p) => /pid_8040/i.test(p));
      if (!path) throw new Error("no Lian Li wireless controller found");
      this.path = path;
      const snap = await this._device("HardwareConfigurationSnapshot");
      this.devices = (snap || [])
        .filter((d) => d.dev_type === 3 && d.FanNum === 0) // dev_type 3 = wireless Strimer
        .map((d, i) => ({
          id: `lconnect:${d.MacStr}`, backend: "lconnect", mac: d.MacStr, ledNum: d.LedNum,
          name: `Lian Li Wireless Strimer${i ? " #" + (i + 1) : ""}`, fullName: `Lian Li Wireless Strimer (${d.MacStr})`,
          vendor: "Lian Li", type: "ledstrip", ledCount: 1, modes: [],
        }));
      this.status = "connected";
      this.error = null;
    } catch (e) {
      this.devices = [];
      this.status = "error";
      this.error = null; // optional backend — don't nag if the L-Connect service isn't running
      this.lastError = e.message;
    }
    return this.status;
  }

  _device(type, body) {
    const devicePath = Buffer.from(this.path).toString("base64");
    return call("Device", { devicePath, type }, body);
  }

  // The engine passes the rendered colour plus the device settings, so animated effects can run on the Strimer itself.
  write(dev, colors, s) {
    let effect = STATIC, color = colors[0];
    // Animated effects run on the Strimer itself; send the base colour so the key stays stable between frames.
    if (s && (s.effect === "rainbow" || s.effect === "wave")) { effect = s.effect === "wave" ? WAVE : RAINBOW; color = s.colorGamma || color; }
    else if (s && s.effect === "breathing") { effect = BREATHING; color = s.colorGamma || color; }
    const key = `${effect}:${color.r | 0},${color.g | 0},${color.b | 0}:${s?.speed}:${s?.brightness}`;
    const now = Date.now();
    const prev = this.last.get(dev.id);
    if (this.busy || (prev && (prev.key === key || now - prev.t < 300))) return;
    this.last.set(dev.id, { key, t: now });
    const bri = effect === STATIC ? 255 : Math.round(((s?.brightness ?? 100) / 100) * 255);
    const entry = {
      StrSingleEffect: effect, EffectScope: 2, ledNum: dev.ledNum, SpeedType: RF_SPEED[s?.speed ?? 5] ?? 5,
      iDir: 0, BrightnessType: bri, UserColors: [argb(color)],
    };
    this.busy = true;
    this._device("StrSingleLightSetting", { MacStr: dev.mac, LightEffectSetArray: Array.from({ length: 6 }, () => ({ ...entry })) })
      .catch((e) => { this.status = "error"; this.lastError = e.message; })
      .finally(() => { this.busy = false; });
  }

  disconnect() { this.status = "disconnected"; }
}

module.exports = { LConnectBackend };
