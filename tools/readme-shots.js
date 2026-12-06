// Captures README screenshots from the built UI in demo mode (sample devices — no hardware, no personal data).
// Run: npm run build:ui && npx electron tools/readme-shots.js   → writes docs/screenshot-*.png
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "docs");
const TABS = [["presets", "Presets"], ["lighting", "Lighting"], ["kraken", "Kraken screen"]];

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // No preload → window.rgb is missing → the UI installs its demo bridge.
  const win = new BrowserWindow({ show: false, width: 1440, height: 900, backgroundColor: "#0a0a0a", webPreferences: { offscreen: true } });
  await win.loadFile(path.join(ROOT, "renderer", "dist", "index.html"));
  await new Promise((r) => setTimeout(r, 1500));
  for (const [key, label] of TABS) {
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('[role=tab]')].find(b => b.textContent.includes(${JSON.stringify(label)}))?.click()`);
    await new Promise((r) => setTimeout(r, 1200));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, `screenshot-${key}.png`), img.toPNG());
    console.log("wrote docs/screenshot-" + key + ".png");
  }
  app.quit();
});
