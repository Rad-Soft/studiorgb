import { useEffect, useRef } from "react"
import { previewColor, type Settings } from "@/lib/rgb"
import { cn } from "@/lib/utils"

// Live preview of what the LEDs are doing: a row of crisp segments, no bloom.
export function LedStrip({ settings, leds = 48, single = false, className }: {
  settings: Pick<Settings, "effect" | "color" | "color2" | "speed" | "brightness">
  leds?: number
  single?: boolean
  className?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const sRef = useRef(settings)
  sRef.current = settings

  useEffect(() => {
    const cv = ref.current!
    const ctx = cv.getContext("2d")!
    let raf = 0
    const t0 = performance.now()
    const draw = () => {
      const dpr = devicePixelRatio
      const w = (cv.width = cv.clientWidth * dpr)
      const h = (cv.height = cv.clientHeight * dpr)
      ctx.clearRect(0, 0, w, h)
      const t = (performance.now() - t0) / 1000
      const n = single ? 1 : leds
      const gap = Math.max(1, 2 * dpr)
      const cw = (w - gap * (n - 1)) / n
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = previewColor(sRef.current, n > 1 ? i / n : 0, i, t, single)
        ctx.beginPath()
        ctx.roundRect(i * (cw + gap), 0, cw, h, Math.min(2 * dpr, cw / 2))
        ctx.fill()
      }
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [leds, single])

  return <canvas ref={ref} className={cn("block h-8 w-full", className)} />
}

// Small square swatch used in lists (two-tone split for 2-colour effects, spectrum for rainbow).
export function SettingsSwatch({ s, className }: { s: Pick<Settings, "effect" | "color" | "color2">; className?: string }) {
  const bg =
    s.effect === "off" ? "#1a1a1a"
      : s.effect === "rainbow" || s.effect === "wave" ? "linear-gradient(90deg,#ff3b3b,#ffd23b,#3bff6e,#3bd8ff,#6b3bff,#ff3bd2)"
        : s.color2 && s.color2 !== s.color && !["static", "breathing", "candle"].includes(s.effect) ? `linear-gradient(90deg, ${s.color} 50%, ${s.color2} 50%)`
          : s.color
  return <span className={cn("inline-block size-3 shrink-0 rounded-[2px] ring-1 ring-white/10", className)} style={{ background: bg }} />
}
