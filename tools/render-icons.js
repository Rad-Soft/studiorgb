// Renders the vector icon designs (CSS) to 1024px PNGs with transparent backgrounds.
// Run: npx electron tools/render-icons.js
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "art", "icons");
const SPECTRUM = "conic-gradient(from 210deg, #ff3b6b, #ff9f1a, #ffe14d, #3dff8b, #22d3ee, #6d5bff, #c84bff, #ff3b6b)";

const designs = {
  // E: dark squircle tile with a bold spectrum ring and a bright core
  "icon-e": `
    <div class="tile" style="background:linear-gradient(145deg,#1b1f33,#090b12)">
      <div class="ring" style="inset:150px;background:${SPECTRUM};-webkit-mask:radial-gradient(circle, transparent 47%, #000 47.5%)"></div>
      <div class="ring" style="inset:410px;background:#fff;box-shadow:0 0 60px 10px #ffffffaa"></div>
    </div>`,
  // F: full spectrum squircle with a thick white ring (an "aperture" of light)
  "icon-f": `
    <div class="tile" style="background:${SPECTRUM}">
      <div class="ring" style="inset:250px;background:#fff;-webkit-mask:radial-gradient(circle, transparent 42%, #000 42.5%)"></div>
    </div>`,
};

const page = (body) => `<!doctype html><html><head><style>
  html,body{margin:0;width:1024px;height:1024px;background:transparent;overflow:hidden}
  .tile{position:absolute;inset:64px;border-radius:220px;overflow:hidden;box-shadow:inset 0 2px 0 #ffffff22}
  .ring{position:absolute;border-radius:50%}
</style></head><body>${body}</body></html>`;

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ show: false, width: 1024, height: 1024, transparent: true, frame: false, webPreferences: { offscreen: true } });
  for (const [name, body] of Object.entries(designs)) {
    await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(page(body)));
    await new Promise((r) => setTimeout(r, 300));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
    fs.writeFileSync(path.join(OUT, `${name}.png`), img.resize({ width: 1024, height: 1024 }).toPNG());
    console.log("wrote", name);
  }
  app.quit();
});
