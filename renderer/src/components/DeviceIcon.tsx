import { Keyboard, Mouse, MemoryStick, Cpu, Fan, Cable, Lightbulb, RectangleHorizontal, Gpu, CircuitBoard, Headphones, Sparkles, Droplets } from "lucide-react"
import type { Device } from "@/lib/rgb"

export function DeviceIcon({ device, className = "size-4" }: { device: Pick<Device, "type" | "name">; className?: string }) {
  const n = device.name.toLowerCase()
  if (n.includes("kraken")) return <Droplets className={className} />
  if (n.includes("strimer")) return <Cable className={className} />
  if (n.includes("fan")) return <Fan className={className} />
  switch (device.type) {
    case "keyboard": return <Keyboard className={className} />
    case "mouse": return <Mouse className={className} />
    case "mousemat": return <RectangleHorizontal className={className} />
    case "dram": return <MemoryStick className={className} />
    case "gpu": return <Gpu className={className} />
    case "motherboard": return <CircuitBoard className={className} />
    case "cooler": return <Fan className={className} />
    case "headset": return <Headphones className={className} />
    case "light": return <Lightbulb className={className} />
    case "ledstrip": return <Cpu className={className} />
    default: return <Sparkles className={className} />
  }
}
