// Read-only HID++ 2.0 probe of everything paired to the Logitech POWERPLAY / Lightspeed receiver (046D:C53A).
// Lists each paired device's name and whether it has a lighting feature (0x8070 / 0x8071) plus its zones/effects.
const HID = require("node-hid");

const SW = 0x0a; // our software id (G HUB uses others), so we can pick out our replies
const iface = HID.devices().find((d) => d.vendorId === 0x046d && d.productId === 0xc53a && d.usagePage === 0xff00 && d.usage === 0x02);
if (!iface) { console.log("HID++ long interface not found"); process.exit(1); }
const h = new HID.HID(iface.path);

function req(dev, feat, fn, params = [], timeout = 600) {
  const buf = new Array(20).fill(0);
  buf[0] = 0x11; buf[1] = dev; buf[2] = feat; buf[3] = (fn << 4) | SW;
  params.forEach((p, i) => (buf[4 + i] = p));
  h.write(buf);
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const r = h.readTimeout(Math.max(1, end - Date.now()));
    if (!r.length || r[1] !== dev) continue;
    if (r[0] === 0x11 && r[2] === feat && r[3] === ((fn << 4) | SW)) return r;
    if (r[0] === 0x11 && r[2] === 0xff && r[3] === feat) return { error: r[5] }; // HID++ 2.0 error
    if (r[0] === 0x10 && r[2] === 0x8f) return { error: "hidpp1-" + r[5] };
  }
  return null;
}
const featIdx = (dev, id) => { const r = req(dev, 0, 0, [id >> 8, id & 0xff]); return r && !r.error && r[4] ? r[4] : 0; };

function name(dev) {
  const f = featIdx(dev, 0x0005);
  if (!f) return "?";
  const len = req(dev, f, 0)?.[4] || 0;
  let s = "";
  while (s.length < len) { const r = req(dev, f, 1, [s.length]); if (!r || r.error) break; s += Buffer.from(r.slice(4, 20)).toString("latin1").replace(/\0.*$/, ""); if (!r[4]) break; }
  return s.slice(0, len);
}

for (let dev = 1; dev <= 7; dev++) {
  const ping = req(dev, 0, 1, [0, 0, 0x5a], 400);
  if (!ping || ping.error) { console.log(`index ${dev}: ${ping?.error ? "no device (" + ping.error + ")" : "no reply"}`); continue; }
  console.log(`index ${dev}: "${name(dev)}" HID++ ${ping[4]}.${ping[5]}`);
  for (const id of [0x8070, 0x8071]) {
    const f = featIdx(dev, id);
    if (!f) continue;
    console.log(`   feature 0x${id.toString(16)} at index ${f}`);
    if (id === 0x8070) {
      const info = req(dev, f, 0);
      const zones = info?.[4] ?? 0;
      console.log(`   zones: ${zones}  raw ${Buffer.from(info.slice(4, 12)).toString("hex")}`);
      for (let z = 0; z < zones; z++) {
        const zi = req(dev, f, 1, [z]);
        const n = zi?.[7] ?? 0; // reply: zone, location(2), effectCount
        const effects = [];
        for (let e = 0; e < n; e++) { const ei = req(dev, f, 2, [z, e]); effects.push(`${e}:0x${((ei[6] << 8) | ei[7]).toString(16)} raw ${Buffer.from(ei.slice(4, 14)).toString("hex")}`); }
        console.log(`   zone ${z}: location 0x${((zi[5] << 8) | zi[6]).toString(16)}  effects [${effects.join(" ")}]  raw ${Buffer.from(zi.slice(4, 12)).toString("hex")}`);
      }
    }
  }
}
h.close();
