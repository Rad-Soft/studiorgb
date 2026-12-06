// Read-only: list the HID++ 2.0 features of a device paired to a Logitech receiver.
// Run: node tools/hidpp-features.js [deviceIndex=1]
const HID = require("node-hid");
const SW = 0x0b;
const DEV = Number(process.argv[2] || 1);
const iface = HID.devices().find((d) => d.vendorId === 0x046d && [0xc53a, 0xc539, 0xc547].includes(d.productId) && d.usagePage === 0xff00 && d.usage === 0x02);
if (!iface) { console.log("No Logitech receiver HID++ interface"); process.exit(1); }
const h = new HID.HID(iface.path);

function req(feat, fn, params = [], timeout = 600) {
  const b = new Array(20).fill(0);
  b[0] = 0x11; b[1] = DEV; b[2] = feat; b[3] = (fn << 4) | SW;
  params.forEach((p, i) => (b[4 + i] = p));
  h.write(b);
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const r = h.readTimeout(Math.max(1, end - Date.now()));
    if (!r.length || r[1] !== DEV) continue;
    if (r[0] === 0x11 && r[2] === feat && r[3] === ((fn << 4) | SW)) return r;
    if (r[0] === 0x11 && r[2] === 0xff) return { err: r[5] };
  }
  return null;
}

const ping = req(0, 1, [0, 0, 0x5a]);
if (!ping || ping.err !== undefined) { console.log("device", DEV, "no reply (asleep? move the mouse)"); process.exit(1); }
const fs = req(0, 0, [0x00, 0x01]); // feature index of IFeatureSet (0x0001)
const fsIdx = fs[4];
const count = req(fsIdx, 0)[4];
const NAMES = { 0x0000: "Root", 0x0001: "FeatureSet", 0x0003: "DeviceFwVersion", 0x0005: "DeviceName", 0x1000: "Battery", 0x1004: "UnifiedBattery",
  0x1b04: "ReprogControls", 0x1d4b: "WirelessStatus", 0x2201: "AdjustableDPI", 0x8060: "ReportRate", 0x8061: "ExtReportRate",
  0x8070: "ColorLEDEffects", 0x8071: "RGBEffects", 0x8100: "OnboardProfiles", 0x8110: "MouseButtonSpy", 0x1802: "DeviceReset" };
const list = [];
for (let i = 0; i <= count; i++) {
  const r = req(fsIdx, 1, [i]);
  if (!r || r.err !== undefined) continue;
  const id = (r[4] << 8) | r[5];
  list.push(`[${i}] 0x${id.toString(16).padStart(4, "0")} ${NAMES[id] || ""}`);
}
console.log(`device ${DEV}: HID++ ${ping[4]}.${ping[5]}, ${count + 1} features`);
console.log(list.join("\n"));
// onboard profiles mode: 0x8100 fn 2 = getOnboardMode (1 = onboard, 2 = host)
const ob = list.find((l) => l.includes("0x8100"));
if (ob) { const idx = Number(ob.match(/\[(\d+)\]/)[1]); const r = req(idx, 2); console.log("onboard profiles mode:", r && r.err === undefined ? (r[4] === 1 ? "ONBOARD" : r[4] === 2 ? "HOST" : r[4]) : "?"); }
h.close();
