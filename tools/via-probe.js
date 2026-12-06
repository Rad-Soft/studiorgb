// Read-only probe of every VIA keyboard's lighting channels. Run: node tools/via-probe.js
const HID = require("node-hid");
const info = HID.devices().find((d) => d.usagePage === 0xff60 && d.usage === 0x61);
if (!info) { console.log("No VIA raw-HID interface found"); process.exit(1); }
console.log(`${info.manufacturer} ${info.product} (${info.vendorId.toString(16)}:${info.productId.toString(16)})`);
const dev = new HID.HID(info.path);

function xfer(bytes) {
  const buf = new Array(33).fill(0);
  bytes.forEach((b, i) => (buf[i + 1] = b)); // buf[0] = report id 0
  dev.write(buf);
  return dev.readTimeout(500);
}

const pv = xfer([0x01]);
console.log("protocol version:", pv.length ? (pv[1] << 8) | pv[2] : "no reply");
const names = { 1: "brightness", 2: "effect", 3: "speed", 4: "color(h,s)" };
for (const [ch, label] of [[1, "backlight"], [2, "rgblight"], [3, "rgb_matrix"], [4, "audio"], [5, "led_matrix"]]) {
  const vals = [];
  for (const id of [1, 2, 3, 4]) {
    const r = xfer([0x08, ch, id]);
    if (r[0] === 0xff) { vals.push(`${names[id]}=unhandled`); continue; }
    vals.push(`${names[id]}=${id === 4 ? r[3] + "," + r[4] : r[3]}`);
  }
  console.log(`channel ${ch} (${label}):`, vals.join("  "));
}
dev.close();
