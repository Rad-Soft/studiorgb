import { useEffect, useRef, useState } from "react"
import { ImageUp, RotateCcw } from "lucide-react"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { rgb, type AppState } from "@/lib/rgb"
import { cn } from "@/lib/utils"

type FaceWindow = Window & { setState?: (s: object) => void }

function clock(now = new Date()) {
  const h = now.getHours() % 12 || 12
  return {
    time: `${h}:${String(now.getMinutes()).padStart(2, "0")}`, ampm: now.getHours() < 12 ? "AM" : "PM",
    date: now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(",", " ·"),
    hourPct: (now.getMinutes() / 60) * 100,
  }
}

export function KrakenView({ state, setState }: { state: AppState; setState: (s: AppState) => void }) {
  const k = state.kraken
  const face = k.face ?? { c1: "#ededed", c2: "#ededed", logo: null, tint: true }
  const timer = useRef<number | undefined>(undefined)
  const frame = useRef<HTMLIFrameElement>(null)
  const [drag, setDrag] = useState(false)
  const connected = k.status === "connected"

  // keep the preview in sync with the real face
  const push = () => (frame.current?.contentWindow as FaceWindow | null)?.setState?.({ ...face, ...clock() })
  useEffect(push)

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault(); setDrag(false)
    const file = e.dataTransfer.files[0]
    if (!file || !/^image\//.test(file.type)) return
    const buf = new Uint8Array(await file.arrayBuffer())
    let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    setState(await rgb().krakenLogo({ name: file.name, data: btoa(bin) }))
  }

  const stats: [string, string][] = [
    ["Liquid", k.temp != null ? `${k.temp.toFixed(1)}°C` : "—"],
    ["Resolution", "640 × 640"],
    ["Accent", face.c1.toUpperCase()],
    ["Link", connected ? "USB · direct" : "Offline"],
  ]

  return (
    <div className="flex flex-1 flex-col">
      <section className="region flex flex-1 flex-col">
        <div className="region-head">
          <span className="label">04 — Kraken Elite screen</span>
          <span className={cn("font-mono text-[10px] tracking-wider uppercase", connected ? "text-success" : "text-destructive")}>{connected ? "Online" : "Offline"}</span>
        </div>
        <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* preview — scales with the window */}
          <div className="grid place-items-center border-border bg-black p-8 lg:border-r">
            <div className="ticks relative aspect-square w-[min(100%,calc(100vh-200px))] max-w-[640px] p-3">
              <div className={cn("relative size-full overflow-hidden rounded-full border border-border-strong", !k.enabled && "opacity-25")}>
                <iframe ref={frame} title="Kraken screen preview" src="kraken-screen.html"
                  className="absolute top-0 left-0 h-[640px] w-[640px] origin-top-left border-0" style={{ transform: "scale(var(--k))" }}
                  onLoad={(e) => {
                    const el = e.currentTarget
                    const fit = () => el.style.setProperty("--k", String(el.parentElement!.clientWidth / 640))
                    fit(); new ResizeObserver(fit).observe(el.parentElement!)
                    push()
                  }} />
              </div>
            </div>
          </div>

          {/* controls */}
          <div className="flex flex-col">
            <label className="flex cursor-pointer items-center justify-between border-b border-border px-4 py-3.5">
              <span className="flex flex-col gap-0.5">
                <span className="text-[13px]">Logo clock</span>
                <span className="text-[12px] text-muted-foreground">Logo, time and date; the ring fills over the hour.</span>
              </span>
              <Switch checked={k.enabled} onCheckedChange={async (v) => setState(await rgb().kraken({ enabled: v }))} />
            </label>

            {/* logo drop zone */}
            <div className="flex flex-col gap-3 border-b border-border px-4 py-4">
              <div className="flex items-center justify-between">
                <span className="label">Logo</span>
                {face.logo && (
                  <Button variant="ghost" size="xs" className="gap-1 text-muted-foreground" onClick={async () => setState(await rgb().krakenLogo("reset"))}>
                    <RotateCcw /> Default
                  </Button>
                )}
              </div>
              <button
                onClick={async () => setState(await rgb().krakenLogo("pick"))}
                onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
                onDragLeave={() => setDrag(false)}
                onDrop={onDrop}
                className={cn(
                  "flex items-center gap-4 rounded-md border border-dashed p-3 text-left transition-colors",
                  drag ? "border-foreground/70 bg-white/[0.04]" : "border-border-strong hover:border-foreground/40 hover:bg-white/[0.02]",
                )}
              >
                <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[4px] border border-border bg-black">
                  {face.logo
                    ? <img src={face.logo} alt="" className="size-10 object-contain" />
                    : <img src="art/mark.png" alt="" className="size-10 object-contain" />}
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-center gap-1.5 text-[13px]"><ImageUp className="size-3.5" /> {face.logo ? "Replace logo" : "Add your logo"}</span>
                  <span className="text-[12px] text-muted-foreground">Drop an image here or click to browse · PNG / SVG with transparency works best</span>
                </span>
              </button>
              <label className={cn("flex cursor-pointer items-center justify-between", !face.logo && "pointer-events-none opacity-35")}>
                <span className="flex flex-col gap-0.5">
                  <span className="text-[13px]">Tint with light colour</span>
                  <span className="text-[12px] text-muted-foreground">Recolours the logo to match the Kraken ring.</span>
                </span>
                <Switch checked={face.tint} onCheckedChange={async (v) => setState(await rgb().kraken({ tint: v }))} />
              </label>
            </div>

            <div className="flex flex-col gap-3 border-b border-border px-4 py-4">
              <div className="flex justify-between"><span className="label">Brightness</span><span className="num text-[12px]">{String(k.brightness).padStart(3, "0")}%</span></div>
              <Slider value={k.brightness} min={0} max={100}
                onValueChange={(v) => {
                  const b = Array.isArray(v) ? v[0] : (v as number)
                  setState({ ...state, kraken: { ...k, brightness: b } })
                  clearTimeout(timer.current)
                  timer.current = window.setTimeout(async () => setState(await rgb().kraken({ brightness: b })), 250)
                }} />
            </div>
            <dl className="grid grid-cols-2">
              {stats.map(([l, v], i) => (
                <div key={l} className={cn("flex flex-col gap-1 border-border px-4 py-3", i % 2 === 0 && "border-r", i < 2 && "border-b")}>
                  <dt className="label">{l}</dt>
                  <dd className="num text-[14px]">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-auto border-t border-border px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
              Drawn by StudioRGB and sent to the cooler over USB — NZXT CAM isn't needed. If another app switches the screen, StudioRGB puts it back within 10 seconds.
            </p>
            {k.error && <p className="border-t border-border px-4 py-3 text-[12px] text-destructive">{k.error}</p>}
          </div>
        </div>
      </section>
    </div>
  )
}
