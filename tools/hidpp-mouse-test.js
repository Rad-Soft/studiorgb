// Test: drive a Logitech mouse's LEDs directly over HID++ (0x8071 software control + 0x8081 per-LED).
// Run: node tools/hidpp-mouse-test.js [deviceIndex=1] [hex=00ff00] [seconds=30]
const HID = require("node-hid");
const SW = 0x0c;
const DEV = Number(process.argv[2] || 1);
const HEX = (process.argv[3] || "00ff00").replace("#", "");
const SECS = Number(process.argv[4] || 30);
const [R, G, B] = [0, 2, 4].map((i) => parseInt(HEX.slice(i, i + 2), 16));

const iface = HID.devices().find((d) => d.vendorId === 0x046d && [0xc53a, 0xc539, 0xc547].includes(d.productId) && d.usagePage === 0xff00 && d.usage === 0x02);
const h = new HID.HID(iface.path);
function req(feat, fn, params = [], wait = true) {
  const b = new Array(20).fill(0);
  b[0] = 0x11; b[1] = DEV; b[2] = feat; b[3] = (fn << 4) | SW;
  params.forEach((p, i) => (b[4 + i] = p));
  h.write(b);
  if (!wait) return null;
  const end = Date.now() + 600;
  while (Date.now() < end) {
    const r = h.readTimeout(Math.max(1, end - Date.now()));
    if (!r.length || r[1] !== DEV) continue;
    if (r[0] === 0x11 && r[2] === feat && (r[3] & 0x0f) === SW) return r;
    if (r[0] === 0x11 && r[2] === 0xff && r[3] === feat) return { err: r[5] };
  }
  return null;
}
const hex = (r) => (r && r.err === undefined ? Buffer.from(r.slice(4, 12)).toString("hex") : r ? `ERR ${r.err}` : "no reply");
const idx = (id) => req(0, 0, [id >> 8, id & 0xff])?.[4] || 0;

const RGB = idx(0x8071), PK = idx(0x8081);
console.log("feature index 0x8071:", RGB, " 0x8081:", PK);
console.log("0x8071 getInfo:", hex(req(RGB, 0, [0xff, 0xff, 0x00])));
console.log("0x8081 getInfo:", hex(req(PK, 0, [0x00])));
// take software control of the lighting (as Solaar does): manageSWControl set, flags 3, 5
console.log("claim SW control:", hex(req(RGB, 5, [0x01, 0x03, 0x05])));

const zones = [0, 1, 2, 3, 4, 5, 6, 7];
const frame = () => {
  for (let i = 0; i < zones.length; i += 4) {
    const p = [];
    for (const z of zones.slice(i, i + 4)) p.push(z, R, G, B);
    req(PK, 1, p, false); // setIndividualRgbZones
  }
  req(PK, 7, [0x00, 0x00, 0x00, 0x00, 0x00], false); // frameEnd
};
frame();
console.log(`holding #${HEX} for ${SECS}s…`);
const t = setInterval(frame, 1000);
setTimeout(() => { clearInterval(t); h.close(); console.log("done"); process.exit(0); }, SECS * 1000);
