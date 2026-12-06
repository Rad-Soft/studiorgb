import { useState } from "react"
import { Plus, Trash2, Power, CheckCircle2, MinusCircle } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { LedStrip } from "@/components/LedStrip"
import { rgb, type AppState, type Preset } from "@/lib/rgb"
import { cn } from "@/lib/utils"

function PresetCard({ p, active, onApply, onDelete, effectLabel }: {
  p: Preset; active: boolean; onApply: () => void; onDelete?: () => void; effectLabel: string
}) {
  const [artOk, setArtOk] = useState(true)
  const swatch = p.settings.effect === "wave" || p.settings.effect === "rainbow"
    ? "linear-gradient(90deg,#ff3b3b,#ffd23b,#3bff6e,#3bd8ff,#6b3bff,#ff3bd2)"
    : p.settings.color2 && p.settings.color2 !== p.settings.color ? `linear-gradient(90deg, ${p.settings.color} 50%, ${p.settings.color2} 50%)` : p.settings.color
  return (
    <button
      onClick={onApply}
      className={cn(
        "group relative flex flex-col rounded-md border bg-background text-left transition-colors",
        active ? "ticks border-foreground/70" : "border-border hover:border-border-strong",
      )}
    >
      <div className="relative m-2 mb-0 aspect-[16/10] overflow-hidden rounded-[3px] border border-border">
        {p.art && artOk
          ? <img src={`art/${p.art}`} alt="" onError={() => setArtOk(false)} className="size-full object-cover" />
          : <div className="size-full" style={{ background: swatch }} />}
        {onDelete && (
          <span role="button" onClick={(e) => { e.stopPropagation(); onDelete() }}
            className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-[3px] border border-border bg-background/90 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive">
            <Trash2 className="size-3.5" />
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
        <span className="truncate text-[13px]">{p.name}</span>
        <span className="label shrink-0">{effectLabel}</span>
      </div>
      <div className="px-3 pt-2 pb-3">
        <LedStrip settings={{ ...p.settings, brightness: Math.max(60, p.settings.brightness) }} leds={20} className="h-1.5" />
      </div>
      {active && <span className="label absolute top-3 left-3 rounded-[3px] bg-foreground px-1.5 py-0.5 !text-background">Active</span>}
    </button>
  )
}

export function PresetsView({ state, setState, selected }: { state: AppState; setState: (s: AppState) => void; selected: Set<string> }) {
  const [onlySelected, setOnlySelected] = useState(false)
  const [name, setName] = useState("")
  const [open, setOpen] = useState(false)
  const [hw, setHw] = useState<{ name: string; saved: boolean; mode?: string; why?: string }[] | null>(null)
  const [hwBusy, setHwBusy] = useState(false)

  const apply = async (p: Preset) => {
    setState(await rgb().applyPreset(p.id, onlySelected ? [...selected] : undefined))
    toast(`${p.name} applied`, { description: onlySelected ? `${selected.size} selected device(s)` : "All devices" })
  }
  const saveHardware = async () => {
    setHwBusy(true)
    try { setHw(await rgb().saveHardware()) } finally { setHwBusy(false) }
  }
  const groups: { key: Preset["source"]; title: string; hint: string }[] = [
    { key: "builtin", title: "Signature", hint: "Tuned for the whole setup" },
    { key: "nzxt", title: "NZXT CAM", hint: "Imported from your CAM profiles" },
    { key: "user", title: "Saved", hint: "Exact per-device snapshots" },
  ]
  const active = state.presets.find((p) => p.id === state.activePreset)

  return (
    <div className="flex flex-col gap-4">
      {/* control row */}
      <section className="region">
        <div className="region-head">
          <span className="label">02 — Presets</span>
          <span className="label">Now: <span className="text-foreground normal-case tracking-normal font-sans text-[12px]">{active?.name ?? "Custom"}</span></span>
        </div>
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button className="gap-1.5" />}><Plus /> Save current look</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Save preset</DialogTitle>
                <DialogDescription>Stores every device's current effect, colours, brightness and speed.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="pname">Name</Label>
                <Input id="pname" value={name} onChange={(e) => setName(e.target.value)} placeholder="Late night" autoFocus />
              </div>
              <DialogFooter>
                <Button onClick={async () => { setState(await rgb().savePreset(name || "My preset")); setOpen(false); setName(""); toast("Preset saved") }}>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Button variant="outline" className="gap-1.5" onClick={saveHardware} disabled={hwBusy}>
            <Power /> {hwBusy ? "Saving…" : "Save as power-on look"}
          </Button>
          <div className="mx-1 h-5 w-px bg-border" />
          <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-muted-foreground">
            <Switch checked={onlySelected} onCheckedChange={setOnlySelected} />
            Apply to selected only <span className="num text-[11px]">({selected.size})</span>
          </label>
        </div>
      </section>

      {groups.map((g) => {
        const items = state.presets.filter((p) => p.source === g.key)
        if (!items.length) return null
        return (
          <section key={g.key} className="region">
            <div className="region-head">
              <span className="label">{g.title} <span className="num ml-1 text-foreground/70">{items.length}</span></span>
              <span className="text-[12px] text-muted-foreground">{g.hint}</span>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-3 p-3">
              {items.map((p) => (
                <PresetCard key={p.id} p={p} active={p.id === state.activePreset}
                  effectLabel={state.effectInfo[p.settings.effect]?.label ?? p.settings.effect}
                  onApply={() => apply(p)}
                  onDelete={p.source === "user" ? async () => setState(await rgb().deletePreset(p.id)) : undefined} />
              ))}
            </div>
          </section>
        )
      })}

      <Dialog open={!!hw} onOpenChange={(o) => !o && setHw(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Power-on look</DialogTitle>
            <DialogDescription>
              Written to each device's own memory so it shows from the moment you press the power button. Devices that can't store lighting show their default until StudioRGB starts.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex max-h-[50vh] flex-col overflow-y-auto rounded-md border border-border">
            {hw?.map((r, i) => (
              <li key={i} className="flex items-start gap-2.5 border-b border-border px-3 py-2 text-[13px] last:border-0">
                {r.saved ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <MinusCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                <div className="min-w-0">
                  <div>{r.name}</div>
                  <div className="text-xs text-muted-foreground">{r.saved ? `Saved as ${r.mode}` : r.why}</div>
                </div>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  )
}
