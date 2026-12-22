"use client"

import { useEffect } from "react"
import { SPRING } from "@/lib/motion"

const PRESSABLE = 'button, [role="button"], [role="option"], a[class*="rounded"], .tile-link'

/**
 * One press feel for the whole site: the control sinks under the finger and
 * springs back on release. A single delegated listener, so no component has to
 * opt in. It animates `scale`, which leaves every component's `transform` alone,
 * and a second press picks up from wherever the spring is.
 * It also records where the last press landed, so dialogs can grow from there.
 */
export default function PressSpring() {
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)")
    let held: { el: HTMLElement; depth: number; down: Animation } | null = null

    const release = () => {
      if (!held) return
      const { el, down } = held
      held = null
      const from = getComputedStyle(el).scale
      down.cancel()
      const frames = [{ scale: from === "none" ? "1" : from }, { scale: "1" }]
      try {
        el.animate(frames, { duration: 520, easing: SPRING.bouncy })
      } catch {
        el.animate(frames, { duration: 380, easing: SPRING.fallback })
      }
    }

    const press = (event: PointerEvent) => {
      const root = document.documentElement
      root.style.setProperty("--tap-x", `${Math.round((event.clientX - window.innerWidth / 2) * 0.12)}px`)
      root.style.setProperty("--tap-y", `${Math.round((event.clientY - window.innerHeight / 2) * 0.12)}px`)
      if (event.button !== 0 || still.matches || !(event.target instanceof Element)) return
      const el = event.target.closest<HTMLElement>(PRESSABLE)
      if (!el || el.matches(":disabled, [aria-disabled='true']")) return
      release()
      // A wide row moves a few pixels; a small chip can give much more.
      const width = el.getBoundingClientRect().width
      const depth = width > 420 ? 0.988 : width > 180 ? 0.972 : 0.93
      const down = el.animate([{ scale: String(depth) }], { duration: 110, easing: "ease-out", fill: "forwards" })
      held = { el, depth, down }
    }

    document.addEventListener("pointerdown", press, { passive: true })
    document.addEventListener("pointerup", release, { passive: true })
    document.addEventListener("pointercancel", release, { passive: true })
    return () => {
      document.removeEventListener("pointerdown", press)
      document.removeEventListener("pointerup", release)
      document.removeEventListener("pointercancel", release)
    }
  }, [])
  return null
}
