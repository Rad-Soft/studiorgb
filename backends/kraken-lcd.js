// NZXT Kraken Elite (2023 0x300C / 2024 0x3012) 640x640 LCD driver — no NZXT CAM needed.
// Protocol from liquidctl (liquidctl/driver/kraken3.py, KrakenZ3):
//   HID (interface 1, 64-byte reports) for commands; WinUSB bulk OUT endpoint 2 (interface 0) for image data.
// Images live in the cooler's memory "buckets". We double-buffer between bucket 0 and 1 so updates don't flicker.
const HID = require("node-hid");
const { usb } = require("usb");

const VID = 0x1e71;
const PIDS = [0x3012, 0x300c];
const SIZE = 640;
const MAGIC = [0x12, 0xfa, 0x01, 0xe8, 0xab, 0xcd, 0xef, 0x98, 0x76, 0x54, 0x32, 0x10];
const TYPE_RAW = 0x02, TYPE_GIF = 0x01;
const RAW_BYTES = SIZE * SIZE * 4;
const SLOT_KB = Math.ceil((20 + RAW_BYTES) / 1024); // memory units are 1 KiB

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class KrakenLCD {
  constructor() {
    this.hid = null;
    this.usbDev = null;
    this.pid = null;
    this.shown = -1; // bucket currently on screen
    this.busy = false;
    this.status = "disconnected";
    this.error = null;
  }

  async connect() {
    try {
      const info = HID.devices().find((d) => d.vendorId === VID && PIDS.includes(d.productId) && d.interface === 1);
      if (!info) throw new Error("Kraken Elite not found");
      this.pid = info.productId;
      this.hid = new HID.HID(info.path);
      this.usbDev = await usb.findDeviceByIds(VID, this.pid);
      if (!this.usbDev) throw new Error("Kraken bulk interface not found");
      await this.usbDev.open();
      await this.usbDev.claimInterface(0);
      this.status = "connected";
      this.error = null;
    } catch (e) {
      this.status = "error";
      this.error = `Kraken screen: ${e.message}`;
      this.close();
    }
    return this.status;
  }

  // Send a command; if `reply` is set, wait for the report starting with those two bytes.
  // On Windows the Kraken's HID descriptor uses the command byte as the report ID and 512-byte
  // output reports, so the buffer starts directly with the command (no leading 0) and is 512 long.
  async cmd(bytes, reply, timeout = 1000) {
    const buf = new Array(512).fill(0);
    bytes.forEach((b, i) => (buf[i] = b));
    this.hid.write(buf);
    if (!reply) return null;
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const r = this.hid.readTimeout(Math.max(1, end - Date.now()));
      if (r.length && r[0] === reply[0] && r[1] === reply[1]) return r;
    }
    throw new Error(`no reply to ${bytes[0].toString(16)} ${bytes[1].toString(16)}`);
  }

  async info() {
    const r = await this.cmd([0x30, 0x01], [0x31, 0x01]);
    return { brightness: r[0x18], orientation: r[0x1a] };
  }

  async setBrightness(pct) {
    const { orientation } = await this.info();
    await this.cmd([0x30, 0x02, 0x01, Math.max(0, Math.min(100, pct | 0)), 0, 0, 0x01, orientation]);
  }

  async liquidTemp() {
    const r = await this.cmd([0x74, 0x01], [0x75, 0x01]);
    return r[15] + r[16] / 10;
  }

  // Back to NZXT's stock liquid-temperature screen.
  async stockScreen() {
    await this.cmd([0x38, 0x01, 0x02, 0x00], [0x39, 0x01]);
    this.shown = -1;
  }

  async _upload(bucket, type, payload) {
    const kb = Math.ceil((20 + payload.length) / 1024);
    const start = bucket * SLOT_KB;
    await this.cmd([0x36, 0x03]);
    await this.cmd([0x32, 0x02, bucket], [0x33, 0x02]).catch(() => {}); // delete (ok if it didn't exist)
    const c = await this.cmd([0x32, 0x01, bucket, bucket + 1, start & 0xff, start >> 8, kb & 0xff, kb >> 8, 0x01], [0x33, 0x01]);
    if (c[14] !== 1) throw new Error("cooler refused the image slot");
    await this.cmd([0x36, 0x01, bucket], [0x37, 0x01]);
    const header = Buffer.alloc(20);
    Buffer.from(MAGIC).copy(header, 0);
    header[12] = type;
    header.writeUInt32LE(payload.length, 16);
    await this.usbDev.transferOut(2, header);
    for (let off = 0; off < payload.length; off += 1 << 20) {
      await this.usbDev.transferOut(2, payload.subarray(off, Math.min(payload.length, off + (1 << 20))));
    }
    await this.cmd([0x36, 0x02], [0x37, 0x02]).catch(() => {});
    const s = await this.cmd([0x38, 0x01, 0x04, bucket], [0x39, 0x01]);
    if (s[14] !== 1) throw new Error("cooler didn't switch to the new image");
    this.shown = bucket;
  }

  // rgba: Buffer of 640*640*4 in R,G,B,A order. Sent as R,G,B,0.
  async showImage(rgba) {
    if (this.busy) return false;
    this.busy = true;
    try {
      if (this.shown === -1) {
        // First upload: start from a clean memory layout.
        await this.stockScreen();
        for (let b = 0; b < 16; b++) await this.cmd([0x32, 0x02, b], [0x33, 0x02]).catch(() => {});
        await sleep(50);
      }
      const raw = Buffer.alloc(RAW_BYTES);
      for (let i = 0; i < RAW_BYTES; i += 4) { raw[i] = rgba[i]; raw[i + 1] = rgba[i + 1]; raw[i + 2] = rgba[i + 2]; }
      await this._upload(this.shown === 0 ? 1 : 0, TYPE_RAW, raw);
      return true;
    } catch (e) {
      this.error = `Kraken screen: ${e.message}`;
      return false;
    } finally {
      this.busy = false;
    }
  }

  async showGif(gifBuffer) {
    if (this.busy) return false;
    this.busy = true;
    try {
      await this.stockScreen();
      for (let b = 0; b < 16; b++) await this.cmd([0x32, 0x02, b], [0x33, 0x02]).catch(() => {});
      await this._upload(0, TYPE_GIF, gifBuffer);
      return true;
    } catch (e) {
      this.error = `Kraken screen: ${e.message}`;
      return false;
    } finally {
      this.busy = false;
    }
  }

  close() {
    try { this.hid?.close(); } catch {}
    try { this.usbDev?.releaseInterface(0).catch(() => {}).finally(() => this.usbDev?.close().catch(() => {})); } catch {}
    this.hid = null;
    this.status = "disconnected";
  }
}

module.exports = { KrakenLCD, SIZE };
