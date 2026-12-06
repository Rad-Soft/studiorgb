import { useEffect, useRef, useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { Sidebar } from "@/components/Sidebar"
import { PresetsView } from "@/components/PresetsView"
import { LightingView } from "@/components/LightingView"
import { KrakenView } from "@/components/KrakenView"
import { rgb, type AppState } from "@/lib/rgb"

const TABS = [
  { value: "presets", label: "Presets", n: "02" },
  { value: "lighting", label: "Lighting", n: "03" },
  { value: "kraken", label: "Kraken screen", n: "04" },
]

export default function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const userPicked = useRef(false)
  const [tab, setTab] = useState<string>("presets")

  useEffect(() => {
    const adopt = (s: AppState) => {
      setState(s)
      if (!userPicked.current) setSelected(new Set(s.devices.map((d) => d.id)))
    }
    rgb().state().then(adopt)
    rgb().onState(adopt)
    const t = setInterval(() => rgb().state().then(setState), 5000)
    // rows in the Lighting tab's device table select a single device
    const onSelect = (e: Event) => { userPicked.current = true; setSelected(new Set([(e as CustomEvent<string>).detail])) }
    window.addEventListener("studiorgb:select", onSelect)
    return () => { clearInterval(t); window.removeEventListener("studiorgb:select", onSelect) }
  }, [])

  if (!state) return <div className="grid h-screen place-items-center font-mono text-xs tracking-widest text-muted-foreground uppercase">Starting</div>

  const pick = (s: Set<string>) => { userPicked.current = true; setSelected(s) }

  return (
    <TooltipProvider>
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="flex h-screen flex-col gap-0">
        {/* top bar — doubles as the window drag handle; right side leaves room for the window buttons */}
        <header className="drag flex h-10 shrink-0 items-stretch border-b border-border">
          <div className="flex w-[312px] shrink-0 items-center gap-2.5 border-r border-border px-4">
            <img src="art/icon.png" alt="" className="size-5" />
            <span className="text-[13px] font-semibold tracking-tight">StudioRGB</span>
            <span className="num text-[10px] text-muted-foreground">v1.0</span>
          </div>
          <TabsList variant="line" className="no-drag h-full gap-0 rounded-none p-0">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value}
                className="h-full flex-none rounded-none border-0 border-r border-border px-5 text-[13px] font-normal data-active:text-foreground">
                <span className="num mr-2 text-[10px] text-muted-foreground">{t.n}</span>{t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="ml-auto flex items-center pr-[150px]">
            <span className="label">Selected <span className="num text-foreground">{selected.size}/{state.devices.length}</span></span>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <Sidebar state={state} selected={selected} setSelected={pick} />
          {/* every tab fills the full height and width; panels stretch instead of leaving dead space */}
          <main className="flex min-w-0 flex-1 flex-col overflow-y-auto p-5">
            <TabsContent value="presets" className="flex flex-1 flex-col"><PresetsView state={state} setState={setState} selected={selected} /></TabsContent>
            <TabsContent value="lighting" className="flex flex-1 flex-col"><LightingView state={state} setState={setState} selected={selected} /></TabsContent>
            <TabsContent value="kraken" className="flex flex-1 flex-col"><KrakenView state={state} setState={setState} /></TabsContent>
          </main>
        </div>
      </Tabs>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  )
}
