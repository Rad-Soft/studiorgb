// What each device can actually do, so the UI can be honest about it.
// Per effect: "full" (looks as designed), "approx" (works, but simplified — see note), "none".
const { EFFECT_INFO } = require("./engine");

const WIRELESS_TYPES = new Set(["mouse", "mousemat", "headset"]);

function capabilities(dev) {
  const notes = [];
  const effects = {};
  const perLed = dev.ledCount > 1;
  const wireless = WIRELESS_TYPES.has(dev.type) || dev.backend === "lconnect";

  for (const [name, info] of Object.entries(EFFECT_INFO)) {
    let level = "full", why = "";
    if (info.spatial && !perLed) { level = "approx"; why = "One colour for the whole device — the pattern plays over time"; }
    if (info.animated && wireless && dev.backend !== "lconnect") { level = "approx"; why = why || "Wireless link limits animation to ~8 fps"; }
    if (dev.backend === "lconnect") {
      if (["static", "off", "breathing", "rainbow", "wave"].includes(name)) { level = "full"; why = name === "static" || name === "off" ? "" : "Runs on the Strimer itself"; }
      else { level = "approx"; why = "Wireless Strimer updates ~3×/s — animation is choppy"; }
    }
    effects[name] = { level, why };
  }

  let control = "Per-LED";
  if (dev.backend === "via") { control = "Whole keyboard"; notes.push("VIA firmware: the whole keyboard shows one colour at a time (no per-key control over VIA)."); notes.push("Nothing is saved to the keyboard — it returns to its own lighting when StudioRGB closes."); }
  if (dev.backend === "hidpp" && dev.kind === "per-led") {
    control = "Per-LED";
    notes.push("Driven directly over Logitech HID++ (per-LED). StudioRGB takes lighting control from the mouse's onboard effect and re-claims it if G HUB takes it back.");
    notes.push("Not saved to the mouse — when StudioRGB closes, G HUB or the mouse's onboard lighting takes over again.");
  } else if (dev.backend === "hidpp") {
    control = "Single zone";
    notes.push("Logo light only. Not saved to the device — G HUB or its own setting takes over when StudioRGB is closed.");
    notes.push("If it flickers, turn on Onboard Memory Mode in G HUB so G HUB stops sending lighting.");
  }
  if (dev.backend === "lconnect") { control = "Whole cable"; notes.push("Wireless Strimer via L-Connect's background service (LConnectService must be running)."); }
  if (dev.backend === "openrgb" && dev.type === "mouse") notes.push("If it flickers, G HUB is also driving it — enable Onboard Memory Mode in G HUB.");
  if (dev.backend === "openrgb" && dev.type === "dram") notes.push("Needs OpenRGB running as Administrator (SMBus access).");
  if (dev.backend === "openrgb" && dev.modes?.length) notes.push(`${dev.modes.filter((m) => !/direct|custom/i.test(m)).length} built-in hardware modes available.`);
  if (!perLed && dev.backend === "openrgb") control = "Single zone";

  const counts = Object.values(effects).reduce((a, e) => ((a[e.level] = (a[e.level] || 0) + 1), a), {});
  const support = counts.approx ? (counts.approx > 4 ? "basic" : "partial") : "full";
  return { control, wireless, perLed, support, effects, notes };
}

module.exports = { capabilities };
