import { useMemo, useRef } from "react"
import { Cpu } from "lucide-react"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { LedStrip } from "@/components/LedStrip"
import { ColorPicker } from "@/components/ColorPicker"
import { DeviceIcon } from "@/components/DeviceIcon"
import { SupportBadge } from "@/components/Sidebar"
import { rgb, SWATCHES, type AppState, type Device, type Settings } from "@/lib/rgb"
import { cn } from "@/lib/utils"

const num = (v: number | readonly number[]) => (Array.isArray(v) ? v[0] : (v as number))

export function LightingView({ state, setState, selected }: { state: AppState; setState: (s: AppState) => void; selected: Set<string> }) {
  const devices = useMemo(() => state.devices.filter((d) => selected.has(d.id)), [state.devices, selected])
  const d: Device | undefined = devices[0]
  const ids = devices.map((x) => x.id)
  const pending = useRef<Partial<Settings>>({})
  const timer = useRef<number | undefined>(undefined)

  const update = (patch: Partial<Settings>) => {
    pending.current = { ...pending.current, ...patch }
    clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      const p = pending.current
      pending.current = {}
      setState(await rgb().update(ids, p))
    }, 60)
  }

  if (!d) {
    return (
      <div className="region grid flex-1 place-items-center text-center">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Cpu className="size-6 opacity-50" />
          <span className="label">Select devices in the list</span>
        </div>
      </div>
    )
  }

  const s = d.settings
  const info = state.effectInfo[s.effect]
  const multi = devices.length > 1
  const effectLevel = (e: string) => {
    const levels = devices.map((x) => x.caps.effects[e]?.level ?? "full")
    return levels.includes("none") ? "none" : levels.includes("approx") ? "approx" : "full"
  }
  // Single device: the reason. Several: which devices simplify it.
  const effectWhy = (e: string) => {
    const approx = devices.filter((x) => x.caps.effects[e]?.level === "approx")
    if (!multi) return approx[0]?.caps.effects[e]?.why ?? ""
    const names = approx.map((x) => x.name.replace(/^(Lian Li|Logitech|NZXT|Womier|Corsair)\s+/, ""))
    return `Simplified on ${names.length}: ${names.join(", ")}`
  }
  const hwModes = !multi ? d.modes.filter((m) => !/direct|custom/i.test(m)) : []

  return (
    <div className="flex flex-1 flex-col gap-4">
      {/* target + live preview */}
      <section className="region">
        <div className="region-head">
          <div className="flex min-w-0 items-center gap-3">
            <span className="label shrink-0">03 — Lighting</span>
            <span className="h-3 w-px bg-border" />
            <DeviceIcon device={d} className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="shrink-0 text-[13px]">{multi ? `${devices.length} devices` : d.name}</span>
            <span className="truncate text-[12px] text-muted-foreground">
              {multi ? devices.map((x) => x.name).join(", ") : `${d.caps.control} · ${d.ledCount} LED${d.caps.wireless ? " · wireless" : ""}`}
            </span>
            {!multi && <SupportBadge support={d.caps.support} />}
          </div>
          <label className="flex shrink-0 cursor-pointer items-center gap-2.5">
            <span className="label">Controlled by StudioRGB</span>
            <Switch checked={s.enabled} onCheckedChange={(v) => update({ enabled: v })} />
          </label>
        </div>
        <div className="bg-black px-4 py-4">
          <LedStrip settings={s} leds={Math.min(72, Math.max(24, d.ledCount))} single={!multi && d.ledCount <= 1} className="h-7" />
        </div>
      </section>

      {/* three equal-height columns that fill the rest of the window */}
      <div className={cn("grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(300px,0.8fr)]", !s.enabled && "pointer-events-none opacity-40")}>
        {/* effects */}
        <section className="region flex flex-col">
          <div className="region-head"><span className="label">Effect</span><span className="label">{info?.label}</span></div>
          <div className="grid flex-1 grid-cols-3">
            {[...state.effects, "__legend"].map((e, i, arr) => {
              const cls = cn("flex w-full h-full min-h-11 items-center justify-between px-4 text-[13px] border-border",
                (i + 1) % 3 !== 0 && "border-r", i < arr.length - 3 && "border-b")
              if (e === "__legend") return <div key={e} className={cn(cls, "label justify-start gap-2")}>◌ simplified</div>
              const lvl = effectLevel(e)
              const on = s.effect === e
              const cell = (
                <button onClick={() => update({ effect: e })}
                  className={cn(cls, "transition-colors", on ? "bg-foreground text-background" : "text-muted-foreground hover:bg-white/[0.03] hover:text-foreground")}>
                  <span>{state.effectInfo[e]?.label ?? e}</span>
                  {lvl === "approx" && <span className={cn("font-mono text-[11px]", on ? "text-background/60" : "text-muted-foreground/70")}>◌</span>}
                </button>
              )
              return lvl === "approx"
                ? <Tooltip key={e}><TooltipTrigger render={<div className="h-full" />}>{cell}</TooltipTrigger><TooltipContent>{effectWhy(e)}</TooltipContent></Tooltip>
                : <div key={e} className="h-full">{cell}</div>
            })}
          </div>
        </section>

        {/* colour + motion */}
        <section className="region flex flex-col">
          <div className="region-head"><span className="label">Colour &amp; motion</span></div>
          <div className="flex flex-1 flex-col">
            <div className="grid grid-cols-2 gap-2 p-4 pb-3">
              <ColorPicker label="Primary" value={s.color} onChange={(v) => update({ color: v })} disabled={info?.colors === 0} />
              <ColorPicker label="Secondary" value={s.color2} onChange={(v) => update({ color2: v })} disabled={(info?.colors ?? 0) < 2} />
            </div>
            <div className="grid grid-cols-6 gap-1.5 px-4 pb-4">
              {SWATCHES.map((c) => (
                <button key={c} onClick={() => update({ color: c, ...(info?.colors === 0 ? { effect: "static" } : {}) })}
                  className={cn("aspect-[2/1] rounded-[3px] ring-1 ring-white/10 transition-transform hover:scale-105", s.color === c && "ring-2 ring-foreground")}
                  style={{ background: c }} aria-label={c} />
              ))}
            </div>
            <div className="flex flex-col border-t border-border">
              <div className="flex flex-col gap-3 border-b border-border px-4 py-4">
                <div className="flex justify-between"><span className="label">Brightness</span><span className="num text-[12px]">{String(s.brightness).padStart(3, "0")}%</span></div>
                <Slider value={s.brightness} min={0} max={100} onValueChange={(v) => update({ brightness: num(v) })} />
              </div>
              <div className={cn("flex flex-col gap-3 px-4 py-4", !info?.animated && "opacity-35")}>
                <div className="flex justify-between"><span className="label">Speed</span><span className="num text-[12px]">{String(s.speed).padStart(2, "0")}/10</span></div>
                <Slider value={s.speed} min={1} max={10} onValueChange={(v) => update({ speed: num(v) })} disabled={!info?.animated} />
              </div>
            </div>
          </div>
        </section>

        {/* support + notes + hardware mode, stacked in one column */}
        <section className="region flex flex-col">
          <div className="region-head"><span className="label">Support</span><span className="label">{multi ? "worst case" : d.caps.support}</span></div>
          <ul className="grid grid-cols-2">
            {state.effects.filter((e) => e !== "off").map((e, i, arr) => {
              const lvl = effectLevel(e)
              const row = (
                <div className={cn("flex items-center justify-between gap-2 border-border px-4 py-2", i % 2 === 0 && "border-r", i < arr.length - 2 && "border-b")}>
                  <span className="truncate text-[12.5px]">{state.effectInfo[e]?.label ?? e}</span>
                  <span className={cn("font-mono text-[10px] tracking-wider uppercase", lvl === "full" ? "text-success" : "text-warning")}>{lvl === "full" ? "Full" : "Approx"}</span>
                </div>
              )
              return (
                <li key={e}>
                  {lvl === "full" ? row : <Tooltip><TooltipTrigger render={<div />}>{row}</TooltipTrigger><TooltipContent>{effectWhy(e)}</TooltipContent></Tooltip>}
                </li>
              )
            })}
          </ul>
          <div className="flex flex-col gap-2 border-t border-border px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
            <span className="label">Notes</span>
            {multi
              ? <p>Hover an <span className="text-warning">Approx</span> effect to see which devices simplify it. Select a single device for its details.</p>
              : (d.caps.notes.length ? d.caps.notes.map((n) => <p key={n}>{n}</p>) : <p>Nothing special — every feature works normally.</p>)}
          </div>
          {hwModes.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
              <span className="label">Hardware mode</span>
              <Select value={null} onValueChange={async (m) => { if (m) setState(await rgb().hardwareMode(d.id, String(m))) }}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Run a built-in mode…" /></SelectTrigger>
                <SelectContent>{hwModes.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </section>
      </div>

      {/* per-device table fills the remaining height: what each selected device is actually doing */}
      <section className="region flex min-h-[220px] flex-1 flex-col">
        <div className="region-head">
          <span className="label">In this selection <span className="num ml-1 text-foreground/70">{devices.length}</span></span>
          <span className="text-[12px] text-muted-foreground">Click a row to edit just that device</span>
        </div>
        <div className="grid grid-cols-[minmax(180px,1.4fr)_110px_150px_80px_90px_minmax(160px,1fr)] border-b border-border px-4 py-2">
          {["Device", "Effect", "Colour", "Bright", "Support", "Live"].map((h) => <span key={h} className="label">{h}</span>)}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {devices.map((x) => (
            <li key={x.id}
              onClick={() => window.dispatchEvent(new CustomEvent("studiorgb:select", { detail: x.id }))}
              className="grid cursor-pointer grid-cols-[minmax(180px,1.4fr)_110px_150px_80px_90px_minmax(160px,1fr)] items-center border-b border-border px-4 py-2 text-[12.5px] last:border-0 hover:bg-white/[0.02]">
              <span className="flex min-w-0 items-center gap-2.5"><DeviceIcon device={x} className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{x.name}</span></span>
              <span className={cn(!x.settings.enabled && "text-muted-foreground")}>{x.settings.enabled ? state.effectInfo[x.settings.effect]?.label ?? x.settings.effect : "Not controlled"}</span>
              <span className="flex items-center gap-2">
                <span className="size-3 rounded-[2px] ring-1 ring-white/10" style={{ background: x.settings.color }} />
                <span className="num text-[11.5px] uppercase text-muted-foreground">{x.settings.color}</span>
              </span>
              <span className="num text-[11.5px] text-muted-foreground">{String(x.settings.brightness).padStart(3, "0")}%</span>
              <SupportBadge support={x.caps.support} />
              <LedStrip settings={x.settings} leds={Math.min(32, Math.max(8, x.ledCount))} single={x.ledCount <= 1} className="h-2.5" />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
