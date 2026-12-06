import { useEffect, useState } from "react"
import { HexColorPicker } from "react-colorful"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Input } from "@/components/ui/input"
import { SWATCHES } from "@/lib/rgb"
import { cn } from "@/lib/utils"

const HEX = /^#?[0-9a-f]{6}$/i

// shadcn Popover + react-colorful (saturation area + hue strip), hex field and swatches.
// The trigger is the colour field itself. No native <input type="color">.
export function ColorPicker({ label, value, onChange, disabled }: {
  label: string; value: string; onChange: (hex: string) => void; disabled?: boolean
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])

  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled}
        render={
          <button className={cn(
            "flex w-full items-center gap-3 rounded-md border border-border bg-background p-1.5 pr-3 text-left outline-none transition-colors",
            "hover:border-border-strong focus-visible:border-foreground/50 data-[popup-open]:border-foreground/60",
            disabled && "pointer-events-none opacity-35",
          )} />
        }
      >
        <span className="size-10 shrink-0 rounded-[3px] ring-1 ring-white/10" style={{ background: value }} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="label">{label}</span>
          <span className="num text-[13px] uppercase">{value}</span>
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[260px] gap-0 rounded-md border border-border bg-popover p-0 shadow-xl">
        <div className="studio-picker p-3">
          <HexColorPicker color={value} onChange={onChange} />
        </div>
        <div className="flex items-center gap-2 border-t border-border p-3">
          <span className="size-8 shrink-0 rounded-[3px] ring-1 ring-white/10" style={{ background: HEX.test(draft) ? (draft.startsWith("#") ? draft : "#" + draft) : value }} />
          <Input
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              if (HEX.test(e.target.value)) onChange((e.target.value.startsWith("#") ? e.target.value : "#" + e.target.value).toLowerCase())
            }}
            className="num h-8 uppercase"
            spellCheck={false}
            aria-label={`${label} hex`}
          />
        </div>
        <div className="grid grid-cols-6 gap-1.5 border-t border-border p-3">
          {SWATCHES.map((c) => (
            <button key={c} onClick={() => onChange(c)} aria-label={c}
              className={cn("aspect-square rounded-[3px] ring-1 ring-white/10 transition-transform hover:scale-110", value.toLowerCase() === c && "ring-2 ring-foreground")}
              style={{ background: c }} />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
