"use client"

import { Fragment, useCallback, useEffect, useRef, useState } from "react"

type IndexItem = { id: string; label: string }
type IndexGroup = { label: string | null; items: IndexItem[] }

// Grouped in reading order; the groups drive the side rail headings and the
// separators in the small-screen top bar. The scroll-spy uses the flat
// list derived from them, so both surfaces always agree.
const GROUPS: IndexGroup[] = [
  { label: null, items: [{ id: "overview", label: "Overview" }] },
  {
    label: "Basics",
    items: [
      { id: "authentication", label: "Authentication" },
      { id: "rate-limits", label: "Rate limits & caching" },
      { id: "errors", label: "Errors" },
    ],
  },
  {
    label: "Endpoints",
    items: [
      { id: "get-models", label: "GET /v1/models" },
      { id: "get-model", label: "GET /v1/models/{id}" },
      { id: "get-changes", label: "GET /v1/changes" },
      { id: "model-object", label: "The model object" },
    ],
  },
  {
    label: "Examples and agents",
    items: [
      { id: "examples", label: "Examples" },
      { id: "agent-prompts", label: "Agent prompts" },
      { id: "agent-access", label: "Agent access" },
    ],
  },
  {
    label: "Tools",
    items: [
      { id: "cli", label: "CLI & plain text" },
      { id: "mcp", label: "MCP server" },
      { id: "feeds", label: "Feeds" },
      { id: "badges", label: "Badges & health" },
    ],
  },
  {
    label: "Reference",
    items: [
      { id: "versioning", label: "Versioning" },
      { id: "labs", label: "Laboratories" },
      { id: "citing", label: "Citing this registry" },
      { id: "support", label: "Support" },
    ],
  },
]

const INDEX: IndexItem[] = GROUPS.flatMap((group) => group.items)

// Scrolls without touching the URL - no hashes, no query params, ever.
function scrollToSection(id: string) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" })
}

/**
 * Section navigation for /docs, in two surfaces driven by one scroll-spy:
 *
 * - Wide screens: a fixed side card in the reserved left lane, starting
 *   clear below the site header. It never moves while reading - no
 *   bouncing dot, no sticky release at the end, no sliding, no fading
 *   away. The active item only changes tick color and text weight. The
 *   card is deliberately NOT a scroll container and has no overscroll
 *   containment (an earlier contained rail swallowed every wheel event
 *   over it, so the page would not scroll there). Rows are compact enough
 *   to fit a normal viewport without internal scrolling. Because the card
 *   is a solid raised panel, it simply stays in place over the footer at
 *   the end of the page, where it reads as a deliberate floating panel
 *   rather than something that vanished.
 * - Narrow screens: a sticky pill bar under the breadcrumb, horizontally
 *   scrollable chips only; vertical wheel events chain to the page.
 */
export default function DocsNav() {
  const [active, setActive] = useState("overview")
  // Briefly owned by clicks: the smooth scroll flies past intermediate
  // sections, so the spy stays quiet until the flight lands.
  const lockUntilRef = useRef(0)
  const barRef = useRef<HTMLElement>(null)
  const chipRefs = useRef(new Map<string, HTMLButtonElement>())

  // Scroll-spy. Section offsets are measured once per layout (mount, resize,
  // font load) into a cache, so scrolling never reads layout per frame. The
  // probe rides at 35% viewport height; at the true bottom of the document
  // the last section owns the nav. No easing toward the document end: the
  // footer is not a section, and racing the probe through the trailing
  // sections made the active item jump at the end.
  useEffect(() => {
    let offsets: { id: string; top: number }[] = []
    let raf = 0

    const measure = () => {
      offsets = INDEX.flatMap((item) => {
        const el = document.getElementById(item.id)
        return el
          ? [{ id: item.id, top: el.getBoundingClientRect().top + window.scrollY }]
          : []
      })
    }

    const pick = () => {
      const vh = window.innerHeight
      const doc = document.documentElement
      if (window.scrollY + vh >= doc.scrollHeight - 2) return INDEX[INDEX.length - 1].id
      const probe = window.scrollY + vh * 0.35
      let current = INDEX[0].id
      for (const entry of offsets) {
        if (entry.top <= probe) current = entry.id
        else break
      }
      return current
    }

    const update = () => {
      raf = 0
      if (Date.now() < lockUntilRef.current) return
      setActive(pick())
    }
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(update)
    }

    let cancelled = false
    measure()
    update()
    document.fonts?.ready.then(() => {
      if (!cancelled) measure()
    })
    window.addEventListener("resize", measure)
    window.addEventListener("scroll", schedule, { passive: true })
    return () => {
      cancelled = true
      window.removeEventListener("resize", measure)
      window.removeEventListener("scroll", schedule)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  // Keep the active chip in view inside the top bar's horizontal scroll
  // area. Scrolls the bar only, never the window.
  useEffect(() => {
    const bar = barRef.current
    const chip = chipRefs.current.get(active)
    if (!bar || !chip) return
    const left = chip.offsetLeft
    if (left < bar.scrollLeft || left + chip.offsetWidth > bar.scrollLeft + bar.clientWidth) {
      bar.scrollTo({
        left: left - bar.clientWidth / 2 + chip.offsetWidth / 2,
        behavior: "smooth",
      })
    }
  }, [active])

  const jump = useCallback((id: string) => {
    lockUntilRef.current = Date.now() + 1200
    setActive(id)
    scrollToSection(id)
  }, [])

  const railButton = (item: IndexItem) => {
    const isActive = item.id === active
    return (
      <button
        type="button"
        onClick={() => jump(item.id)}
        aria-controls={item.id}
        aria-current={isActive ? "location" : undefined}
        data-active={isActive}
        className={`relative flex w-full items-center gap-2.5 rounded-md py-0.5 pl-2 pr-2 text-left text-small leading-5 transition-colors duration-200 ease-settle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink ${
          isActive
            ? "font-medium text-fg-strong"
            : "text-fg-muted hover:bg-black/[0.04] hover:text-fg-strong dark:hover:bg-white/[0.06]"
        }`}
      >
        <span
          aria-hidden
          className={`h-0.5 w-3 shrink-0 rounded-full transition-colors duration-200 ease-settle ${
            isActive ? "bg-accent" : "bg-black/[0.15] dark:bg-white/[0.15]"
          }`}
        />
        <span className="whitespace-nowrap">{item.label}</span>
      </button>
    )
  }

  return (
    <>
      {/* Wide screens: fixed side card. The left offset aligns it with the
          centered 78rem container; the page grid holds the lane open. It
          starts below the site header and stays for the whole page,
          footer included, as a solid floating panel. */}
      <aside
        className="fixed top-20 z-30 hidden w-48 min-[1440px]:block"
        style={{ left: "max(0px, calc(50% - 39rem))" }}
      >
        <div className="card p-3">
          <div className="flex items-center gap-2 px-1">
            <span aria-hidden className="h-4 w-0.5 shrink-0 rounded-full bg-accent" />
            <h2 className="text-small font-semibold text-fg-strong">On this page</h2>
          </div>
          <div
            aria-hidden
            className="mx-1 mt-2.5 border-t border-black/[0.06] dark:border-white/[0.08]"
          />
          <nav aria-label="Reference sections" className="relative mt-2">
            <span
              aria-hidden
              className="absolute bottom-1 left-3.5 top-1 w-px bg-black/[0.08] dark:bg-white/[0.08]"
            />
            {GROUPS.map((group, groupIndex) => (
              <div key={group.label ?? "top"} className={groupIndex === 0 ? "" : "mt-2.5"}>
                {group.label ? (
                  <div className="pb-0.5 pl-8 text-caption font-medium text-fg-muted">
                    {group.label}
                  </div>
                ) : null}
                <ul className="flex flex-col gap-0.5">{group.items.map((item) => (
                  <li key={item.id}>{railButton(item)}</li>
                ))}</ul>
              </div>
            ))}
          </nav>
          <div className="mt-3 flex items-center justify-between border-t border-black/[0.06] px-1 pt-2.5 dark:border-white/[0.08]">
            <span className="text-caption font-medium text-fg-muted">19 sections</span>
            <span className="font-mono text-caption tabular-nums text-fg-muted">API v1</span>
          </div>
        </div>
      </aside>

      {/* Narrow screens: sticky pill bar under the breadcrumb. */}
      <div className="sticky top-3 z-40 mb-6 min-[1440px]:hidden">
        <div className="flex items-center gap-1 rounded-full border border-black/[0.08] bg-[var(--surface-raised)] px-1.5 py-1.5 shadow-sm dark:border-white/[0.08]">
          <span className="hidden shrink-0 items-center gap-2 pl-2 pr-1.5 sm:flex">
            <span aria-hidden className="h-4 w-0.5 shrink-0 rounded-full bg-accent" />
            <span className="whitespace-nowrap text-caption font-medium text-fg-muted">
              On this page
            </span>
          </span>
          <nav
            ref={barRef}
            aria-label="Reference sections"
            className="relative flex items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {GROUPS.map((group, groupIndex) => (
              <Fragment key={group.label ?? "top"}>
                {groupIndex > 0 ? (
                  <span
                    aria-hidden
                    className="mx-1.5 h-4 w-px shrink-0 bg-black/[0.12] dark:bg-white/[0.12]"
                  />
                ) : null}
                {group.items.map((item) => {
                  const isActive = item.id === active
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        if (el) chipRefs.current.set(item.id, el)
                        else chipRefs.current.delete(item.id)
                      }}
                      type="button"
                      onClick={() => jump(item.id)}
                      aria-controls={item.id}
                      aria-current={isActive ? "location" : undefined}
                      data-active={isActive}
                      className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-small leading-5 transition-colors duration-200 ease-settle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink ${
                        isActive
                          ? "ink-solid font-medium"
                          : "text-fg-muted hover:bg-black/[0.05] hover:text-fg-strong dark:hover:bg-white/[0.07]"
                      }`}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </Fragment>
            ))}
          </nav>
        </div>
      </div>
    </>
  )
}
