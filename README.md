# StudioRGB

One app for all the RGB in your PC — GPU, RAM, motherboard, fans and controllers, ARGB cables, keyboard, mouse,
mousepad — plus a custom face for NZXT Kraken Elite AIO screens. No vendor apps required.

![Presets](docs/screenshot-presets.png)

StudioRGB is a Windows desktop app (Electron + React + [shadcn/ui](https://ui.shadcn.com)) that sits on top of
[OpenRGB](https://openrgb.org) and adds direct drivers for hardware OpenRGB can't reach.

## Features

- **One effect engine for everything** — Static, Gradient, Breathing, Fade, Flow, Pulse, Chase, Candle, Rainbow, Spectrum. Per-LED where the hardware allows, with gamma correction so LED colours match the picker.
- **Presets** — signature scenes, your own snapshots, and a one-click **import of NZXT CAM lighting profiles**.
- **Honest capability reporting** — every device is rated Full / Partial / Basic, and effects a device can only approximate (single-zone, slow wireless links) are marked with the reason.
- **Power-on look** — writes your look into device memory where supported (e.g. Corsair DDR5, MSI boards, VIA keyboards) so it shows before Windows starts.
- **Kraken Elite screen without NZXT CAM** — a clock face with your own logo, drawn by the app and sent straight to the cooler over USB.
- **Runs quietly** — closes to the tray, starts with Windows, restores your last preset.

| Lighting | Kraken screen |
| --- | --- |
| ![Lighting](docs/screenshot-lighting.png) | ![Kraken](docs/screenshot-kraken.png) |

## Supported hardware

| Backend | Talks to | Examples |
| --- | --- | --- |
| **OpenRGB** (SDK server) | everything [OpenRGB supports](https://openrgb.org/devices.html) | ASUS/MSI/Gigabyte GPUs and boards, Corsair/G.Skill RAM, NZXT RGB & fan controllers, Kraken rings, Lian Li Strimer (wired), Logitech mice |
| **VIA** (raw HID) | any QMK/VIA keyboard with RGB Matrix or RGB Light | most VIA-enabled mechanical keyboards |
| **Logitech HID++ 2.0** | devices paired to a Lightspeed/POWERPLAY receiver: LIGHTSYNC mice per-LED (features 0x8071 + 0x8081, preferred over OpenRGB's driver) and single-zone lights (0x8070) | G502 X Plus, POWERPLAY mousepad logo |
| **Lian Li L-Connect service** | Lian Li wireless devices via the local L-Connect service API | Strimer Plus wireless |
| **NZXT Kraken LCD** (HID + bulk USB) | Kraken Elite 2023 (`1E71:300C`) and 2024 (`1E71:3012`) 640×640 screens | custom clock face with your logo |

Wireless and single-zone devices work but simplify some effects — the app tells you which and why.

## Requirements

- Windows 10/11
- [OpenRGB](https://openrgb.org) 1.0+ with **SDK Server** enabled (`OpenRGB.exe --server`). Run it as Administrator if you want RAM/SMBus devices. Default address `127.0.0.1:6742` — change it from the sidebar footer.
- Close vendor RGB apps (NZXT CAM, iCUE, Armoury Crate, L-Connect window, MSI Center) — two programs driving the same controller makes lights flicker. Logitech G HUB can stay for DPI; turn on *Onboard Memory Mode* if a Logitech light flickers.
- Optional: Lian Li **L-Connect service** (only the background service) for Lian Li wireless devices.

`tools/setup-autostart.ps1` (run elevated) automates the boot setup: it creates a logon task that starts OpenRGB as Administrator and stops common RGB vendor apps from auto-starting. Every change is backed up; run it again with `-Undo` to revert.

## Install

Download the installer from [Releases](https://github.com/Rad-Soft/studiorgb/releases) (see the [code signing policy](#code-signing-policy)), or build it yourself:

```sh
npm install
npm run dist          # → release/StudioRGB Setup x.y.z.exe
```

## Develop

```sh
npm install
npm run dev           # builds the UI and starts Electron
```

Work on the UI **without any RGB hardware**: run `npm run dev` inside `renderer/` and open the Vite URL — outside
Electron the UI switches to a demo bridge with sample devices (`renderer/src/lib/mock.ts`).
`npx electron tools/readme-shots.js` regenerates the README screenshots from that demo mode.

### Layout

```
main.js               Electron main: settings, IPC, tray, preset + power-on logic
engine.js             effect engine — renders per-LED colours ~30 fps and pushes them to backends
capabilities.js       what each device can really do (per effect: full / approx + reason)
presets.js            built-in scenes + NZXT CAM profile import + saved snapshots
kraken-screen.js      renders the Kraken face off-screen and keeps it on the cooler
backends/
  openrgb.js          OpenRGB SDK client (+ hardware save, hardware Static for wireless mice)
  via.js              VIA keyboards
  hidpp.js            Logitech HID++ 2.0 lighting (0x8070)
  lconnect.js         Lian Li L-Connect service API
  kraken-lcd.js       Kraken Elite LCD protocol (bucket memory, bulk upload)
renderer/             React + Tailwind + shadcn/ui front end (Vite)
tools/                probes for new hardware, boot setup script, art tooling
```

### Adding a backend

A backend is a class with `connect()`, `devices[]` (`{ id, backend, name, type, ledCount, modes }`), `status`, and
`write(dev, colors, settings?)` where `colors` is an array of gamma-corrected `{ r, g, b }`. Register it in `main.js`
(`new Engine({ ... })` and `allDevices()`), then describe its limits in `capabilities.js`.

## Notes

- `openrgb-sdk` is patched (`patches/`, applied on install) to tolerate mode flags newer than the library knows.
- The Kraken LCD protocol follows [liquidctl](https://github.com/liquidctl/liquidctl)'s `kraken3` driver. On Windows the
  cooler's HID descriptor uses the command byte as the report ID with 512-byte output reports.
- Preset artwork and the app icon were generated for this project.

StudioRGB is not affiliated with NZXT, Lian Li, Logitech, Corsair, ASUS, MSI or the OpenRGB project. Product names are trademarks of their owners.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- Release installers are built from this repository by [GitHub Actions](.github/workflows/release.yml) on GitHub-hosted runners, then signed through SignPath.
- **Committers and reviewers:** [members of the Rad-Soft organization](https://github.com/orgs/Rad-Soft/people). Changes from anyone else are reviewed through pull requests before merging.
- **Approvers:** [Rad-Soft organization owners](https://github.com/orgs/Rad-Soft/people?query=role%3Aowner). Every signing request is approved manually.

### Privacy

StudioRGB does not send any information to other networked systems unless specifically requested by the user or the person installing or operating it. It only talks to programs on your own PC (the OpenRGB SDK server and, if installed, the Lian Li L-Connect service) and to USB devices.

## License

[MIT](LICENSE)
