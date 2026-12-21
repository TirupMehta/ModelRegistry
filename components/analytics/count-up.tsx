"use client"

import { useEffect, useRef, useState } from "react"

/** Tracks the OS "reduce motion" preference, including live changes. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReduced(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  return reduced
}

/**
 * Counts from the previously shown figure to the next one. Kept in its own
 * component so each animation frame re-renders only this text node, never the
 * chart or the lists. Under reduced motion the new figure is set directly.
 */
export default function CountUp({
  value,
  format,
  duration = 760,
}: {
  value: number
  format: (value: number) => string
  /** Milliseconds. */
  duration?: number
}) {
  const reduceMotion = usePrefersReducedMotion()
  const [display, setDisplay] = useState(0)
  const currentRef = useRef(0)

  useEffect(() => {
    if (reduceMotion) {
      currentRef.current = value
      setDisplay(value)
      return
    }

    const from = currentRef.current
    if (Math.abs(from - value) < 0.0001) {
      currentRef.current = value
      setDisplay(value)
      return
    }

    let frame = 0
    const started = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / duration)
      // Quart ease-out: moves immediately, settles without a bounce.
      const eased = 1 - Math.pow(1 - progress, 4)
      const next = from + (value - from) * eased
      currentRef.current = next
      setDisplay(next)
      if (progress < 1) frame = requestAnimationFrame(tick)
      else {
        currentRef.current = value
        setDisplay(value)
      }
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, duration, reduceMotion])

  return <>{format(display)}</>
}
