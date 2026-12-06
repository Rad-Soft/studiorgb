// Drives the Kraken Elite LCD: renders renderer/public/kraken-screen.html off-screen at 640x640 and uploads it
// when anything on the face changes (minute, colours, logo). Colours follow the Kraken ring's StudioRGB settings.
const { BrowserWindow } = require("electron");
const path = require("path");
const fs = require("fs");
const { KrakenLCD, SIZE } = require("./backends/kraken-lcd");

// The face page ships inside the UI build (renderer/dist); fall back to the source copy when the UI isn't built.
const FACE_PAGE = [path.join(__dirname, "renderer", "dist", "kraken-screen.html"), path.join(__dirname, "renderer", "public", "kraken-screen.html")]
  .find((p) => fs.existsSync(p));

// Everything the face shows apart from colours/logo, for "now".
function clockState(now = new Date()) {
  const h = now.getHours() % 12 || 12;
  return {
    time: `${h}:${String(now.getMinutes()).padStart(2, "0")}`,
    ampm: now.getHours() < 12 ? "AM" : "PM",
    date: now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(",", " ·"),
    hourPct: (now.getMinutes() / 60) * 100,
  };
}

class KrakenScreen {
  constructor(getFace) {
    this.getFace = getFace; // () => { c1, c2, logo?: fileUrl, tint?: bool }
    this.lcd = new KrakenLCD();
    this.win = null;
    this.timer = null;
    this.lastKey = null;
    this.temp = null;
    this.enabled = false;
  }

  get status() { return this.lcd.status; }
  get error() { return this.lcd.error; }

  async start() {
    this.enabled = true;
    if (this.lcd.status !== "connected") await this.lcd.connect();
    if (this.lcd.status !== "connected") return;
    if (!this.win) {
      this.win = new BrowserWindow({
        show: false, width: SIZE, height: SIZE, useContentSize: true, frame: false,
        webPreferences: { offscreen: true, zoomFactor: 1 },
      });
      this.win.webContents.setFrameRate(1);
      await this.win.loadFile(FACE_PAGE);
    }
    this.tick();
    this.timer = setInterval(() => this.tick(), 3000);
  }

  async tick() {
    if (!this.enabled || this.lcd.busy) return;
    try { this.temp = await this.lcd.liquidTemp(); } catch {}
    // Keep-alive: other software (NZXT CAM, or anything that launches it) can switch the cooler back to its
    // stock screen, and the cooler can't tell us which screen it's showing. So re-point it at our image every
    // 10 s; if that fails, force a fresh upload.
    if (this.lcd.shown >= 0 && Date.now() - (this.lastAssert || 0) > 10000) {
      this.lastAssert = Date.now();
      try {
        const r = await this.lcd.cmd([0x38, 0x01, 0x04, this.lcd.shown], [0x39, 0x01]);
        if (r[14] !== 1) { this.lcd.shown = -1; this.lastKey = null; }
      } catch { this.lcd.shown = -1; this.lastKey = null; }
    }
    // The LCD is a normal display, so colours go out as picked (no LED gamma).
    const state = { ...this.getFace(), ...clockState() };
    const key = JSON.stringify(state);
    if (key === this.lastKey) return;
    await this.win.webContents.executeJavaScript(`setState(${key})`);
    await new Promise((r) => setTimeout(r, 150)); // let the frame paint
    const img = await this.win.webContents.capturePage({ x: 0, y: 0, width: SIZE, height: SIZE });
    const sized = img.getSize().width === SIZE ? img : img.resize({ width: SIZE, height: SIZE });
    if (process.env.STUDIORGB_KRAKEN_PREVIEW) fs.writeFileSync(process.env.STUDIORGB_KRAKEN_PREVIEW, sized.toPNG());
    const bgra = sized.toBitmap(); // BGRA on Windows
    const rgba = Buffer.alloc(bgra.length);
    for (let i = 0; i < bgra.length; i += 4) { rgba[i] = bgra[i + 2]; rgba[i + 1] = bgra[i + 1]; rgba[i + 2] = bgra[i]; rgba[i + 3] = 255; }
    if (await this.lcd.showImage(rgba)) this.lastKey = key;
  }

  async stop() {
    this.enabled = false;
    clearInterval(this.timer);
    this.timer = null;
    this.lastKey = null;
    if (this.lcd.status === "connected") { try { await this.lcd.stockScreen(); } catch {} }
  }

  async setBrightness(pct) { if (this.lcd.status === "connected") await this.lcd.setBrightness(pct); }

  close() { clearInterval(this.timer); this.win?.destroy(); this.lcd.close(); }
}

module.exports = { KrakenScreen, clockState };
