"use client"

import { useLayoutEffect, useRef, type ReactNode } from "react"

/**
 * Lets a dialog leave the way it came. Closing unmounts it at once (so focus,
 * scroll and URL state are never delayed); an inert copy then plays the exit.
 */
export default function ExitGhost({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const host = ref.current
    return () => {
      const node = host?.firstElementChild as HTMLElement | null | undefined
      if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
      const ghost = node.cloneNode(true) as HTMLElement
      ghost.classList.remove("dialog-scrim")
      ghost.classList.add("dialog-leaving")
      ghost.removeAttribute("role")
      ghost.removeAttribute("aria-modal")
      ghost.setAttribute("aria-hidden", "true")
      ghost.inert = true
      ghost.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"))
      ghost.querySelector(".dialog-panel")?.classList.replace("dialog-panel", "dialog-panel-leaving")
      // A clone starts at the top; keep the reader's place while it fades.
      const scrolled = [node, ...node.querySelectorAll<HTMLElement>("*")].map((el) => el.scrollTop)
      document.body.appendChild(ghost)
      ;[ghost, ...ghost.querySelectorAll<HTMLElement>("*")].forEach((el, i) => {
        if (scrolled[i]) el.scrollTop = scrolled[i]
      })
      window.setTimeout(() => ghost.remove(), 220)
    }
  }, [])

  return (
    <div ref={ref} className="contents">
      {children}
    </div>
  )
}
