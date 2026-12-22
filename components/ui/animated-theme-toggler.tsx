"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { Moon, Sun } from "lucide-react"
import { cn } from "@/lib/utils"
import { toggleFeedback } from "@/lib/feedback"

type AnimatedThemeTogglerProps = React.ComponentPropsWithoutRef<"button">

type ViewTransitionDoc = Document & {
  startViewTransition?: (callback: () => void) => { finished?: Promise<void> }
}

// The theme switch. The old expanding-circle wipe is gone: a toggle now
// crossfades the page through the browser's view transition (see
// globals.css), or changes instantly where that is unsupported or unwanted.
export const AnimatedThemeToggler = ({ className, ...props }: AnimatedThemeTogglerProps) => {
  const [isDark, setIsDark] = useState(false)
  // Bumped on every toggle so a late cleanup from an earlier one cannot
  // remove the transition lock of the one still running.
  const swapId = useRef(0)

  // The theme class is set by the boot script before hydration, and can also
  // be toggled elsewhere, so the icon follows the document, not local state.
  useEffect(() => {
    const updateTheme = () => {
      setIsDark(document.documentElement.classList.contains("dark"))
    }

    updateTheme()

    const observer = new MutationObserver(updateTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })

    return () => observer.disconnect()
  }, [])

  const applyTheme = useCallback(() => {
    const root = document.documentElement
    const newTheme = !root.classList.contains("dark")
    setIsDark(newTheme)
    root.classList.toggle("dark", newTheme)
    try {
      localStorage.setItem("theme", newTheme ? "dark" : "light")
    } catch {
      // Restricted storage context: still apply theme class and chrome color.
    }
    // Keep browser chrome in step with the page.
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", newTheme ? "#111111" : "#f3f0e9")
  }, [])

  const toggleTheme = useCallback(() => {
    toggleFeedback()
    const root = document.documentElement
    const doc = document as ViewTransitionDoc
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const id = ++swapId.current
    const release = () => {
      if (id === swapId.current) root.classList.remove("no-transitions")
    }
    // Swap with no element-level transitions running: otherwise the centre
    // content and the page around it fade at their own speeds and the two
    // crossfade on top of each other.
    const swap = () => {
      root.classList.add("no-transitions")
      applyTheme()
    }
    if (typeof doc.startViewTransition === "function" && !reduced) {
      const transition = doc.startViewTransition(() => flushSync(swap))
      transition.finished?.then(release, release)
    } else {
      swap()
      requestAnimationFrame(() => requestAnimationFrame(release))
    }
  }, [applyTheme])

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn("transition-colors", className)}
      {...props}
    >
      {isDark ? <Sun size={15} /> : <Moon size={15} />}
      <span className="sr-only">Toggle theme</span>
    </button>
  )
}
