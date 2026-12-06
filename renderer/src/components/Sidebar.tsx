import { useState } from "react"
import { Server } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { rgb } from "@/lib/rgb"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DeviceIcon } from "@/components/DeviceIcon"
import { SettingsSwatch } from "@/components/LedStrip"
import type { AppState, Device } from "@/lib/rgb"
import { cn } from "@/lib/utils"

const SUPPORT: Record<string, { label: string; dot: string; tip: string }> = {
  full: { label: "Full", dot: "bg-success", tip: "Every effect works as designed" },
  partial: { label: "Partial", dot: "bg-warning", tip: "Some effects are simplified on this device" },
  basic: { label: "Basic", dot: "bg-muted-foreground", tip: "One colour at a time, or slow updates — animations are simplified" },
}

const BACKENDS: { key: string; label: string; tip: string }[] = [
  { key: "openrgb", label: "OpenRGB", tip: "GPU, RAM, motherboard, NZXT, Strimer, mouse" },
  { key: "keyboard", label: "VIA", tip: "Womier keyboard" },
  { key: "logitech", label: "HID++", tip: "Logitech POWERPLAY logo" },
  { key: "lconnect", label: "L-Connect", tip: "Wireless GPU Strimer" },
]

export function SupportBadge({ support }: { support: string }) {
  const s = SUPPORT[support] ?? SUPPORT.basic
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-wider text-muted-foreground uppercase" />}>
        <span className={cn("size-1.5 rounded-full", s.dot)} />{s.label}
      </TooltipTrigger>
      <TooltipContent>{s.tip}</TooltipContent>
    </Tooltip>
  )
}

// OpenRGB server address (host:port) — popover form, saved in settings.
function ServerSetting({ state }: { state: AppState }) {
  const [host, setHost] = useState(state.host)
  const [port, setPort] = useState(String(state.port))
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) { setHost(state.host); setPort(String(state.port)) } }}>
      <PopoverTrigger render={<button className="flex items-center gap-1.5 rounded-[3px] px-1 py-0.5 hover:bg-white/[0.04]" />}>
        <Server className="size-3 text-muted-foreground" />
        <span className="num text-[11px] text-muted-foreground">{state.host}:{state.port}</span>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-[280px] gap-3 rounded-md border border-border p-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px]">OpenRGB server</span>
          <span className="text-[12px] text-muted-foreground">Where OpenRGB's SDK server is listening. The default is 127.0.0.1:6742.</span>
        </div>
        <div className="grid grid-cols-[1fr_90px] gap-2">
          <Input value={host} onChange={(e) => setHost(e.target.value)} className="num h-8" aria-label="Host" />
          <Input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} className="num h-8" aria-label="Port" />
        </div>
        <Button size="sm" onClick={async () => { await rgb().setServer({ host, port: Number(port) || 6742 }); setOpen(false) }}>Connect</Button>
      </PopoverContent>
    </Popover>
  )
}

export function Sidebar({ state, selected, setSelected }: {
  state: AppState
  selected: Set<string>
  setSelected: (s: Set<string>) => void
}) {
  const all = state.devices.length > 0 && selected.size === state.devices.length
  const toggle = (d: Device, on: boolean) => {
    const n = new Set(selected)
    if (on) n.add(d.id); else n.delete(d.id)
    setSelected(n)
  }

  return (
    <aside className="flex h-full w-[312px] shrink-0 flex-col border-r border-border">
      {/* backends */}
      <div className="grid grid-cols-2 border-b border-border">
        {BACKENDS.map((b, i) => {
          const ok = state.backends?.[b.key] === "connected"
          return (
            <Tooltip key={b.key}>
              <TooltipTrigger render={<div className={cn("flex items-center justify-between px-4 py-2.5", i % 2 === 0 && "border-r border-border", i < 2 && "border-b border-border")} />}>
                <span className="label">{b.label}</span>
                <span className={cn("font-mono text-[10px] tracking-wider uppercase", ok ? "text-success" : "text-destructive")}>{ok ? "Online" : "Offline"}</span>
              </TooltipTrigger>
              <TooltipContent>{b.tip}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>

      {/* device table header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <span className="label">01 — Devices <span className="num ml-1 text-foreground/70">{state.devices.length}</span></span>
        <label className="flex cursor-pointer items-center gap-2">
          <span className="label">All</span>
          <Checkbox checked={all} onCheckedChange={(v) => setSelected(v ? new Set(state.devices.map((d) => d.id)) : new Set())} />
        </label>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <ul>
          {state.devices.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Looking for devices…</li>}
          {state.devices.map((d) => {
            const on = selected.has(d.id)
            return (
              <li key={d.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={(e) => (e.ctrlKey || e.shiftKey ? toggle(d, !on) : setSelected(new Set([d.id])))}
                  className={cn(
                    "relative flex cursor-pointer items-center gap-3 border-b border-border px-4 py-2.5 transition-colors",
                    on ? "bg-white/[0.035]" : "hover:bg-white/[0.02]",
                    !d.settings.enabled && "opacity-45",
                  )}
                >
                  {on && <span className="absolute inset-y-0 left-0 w-[2px] bg-foreground" />}
                  <span onClick={(e) => e.stopPropagation()} className="flex">
                    <Checkbox checked={on} onCheckedChange={(v) => toggle(d, !!v)} />
                  </span>
                  <DeviceIcon device={d} className={cn("size-4 shrink-0", on ? "text-foreground" : "text-muted-foreground")} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]" title={d.fullName}>{d.name}</div>
                    <div className="mt-0.5 flex items-center gap-3">
                      <span className="num text-[10.5px] text-muted-foreground">{String(d.ledCount).padStart(3, "0")} LED</span>
                      <SupportBadge support={d.caps.support} />
                    </div>
                  </div>
                  <SettingsSwatch s={d.settings} />
                </div>
              </li>
            )
          })}
        </ul>
      </ScrollArea>

      <div className="flex items-center justify-between border-t border-border px-4 py-2">
        <ServerSetting state={state} />
        <span className="num text-[11px] text-muted-foreground">{state.devices.reduce((a, d) => a + d.ledCount, 0)} LEDs</span>
      </div>
    </aside>
  )
}
