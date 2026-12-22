"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/** Write text to the clipboard with a selectable textarea fallback. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to execCommand fallback.
  }

  if (typeof document === "undefined") return false
  const ta = document.createElement("textarea")
  ta.value = text
  ta.setAttribute("readonly", "")
  ta.style.position = "fixed"
  ta.style.opacity = "0"
  document.body.appendChild(ta)
  ta.select()
  let ok = false
  try {
    ok = document.execCommand("copy")
  } catch {
    ok = false
  } finally {
    document.body.removeChild(ta)
  }
  return ok
}

/** Shared copy-with-reset state that cleans up timers on repeat clicks and unmount. */
export function useCopy(resetMs = 2000) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => clearTimer, [clearTimer])

  const copy = useCallback(
    async (text: string): Promise<boolean> => {
      const ok = await copyToClipboard(text)
      clearTimer()
      if (ok) {
        setCopied(true)
        timerRef.current = setTimeout(() => {
          setCopied(false)
          timerRef.current = null
        }, resetMs)
      }
      return ok
    },
    [clearTimer, resetMs],
  )

  const reset = useCallback(() => {
    clearTimer()
    setCopied(false)
  }, [clearTimer])

  return { copied, copy, reset }
}
