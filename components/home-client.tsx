"use client"

import { useState, useMemo, useEffect, useCallback, useRef } from "react"
import Link from "next/link"
import TextWithBlur from "@/components/text-with-blur"
import ModelDetailsModal from "@/components/model-details-modal"
import type { ModelListItem } from "@/lib/model-list"
import { companies } from "@/data/companies"
import { datasetRevision } from "@/data/revision"
import { formatDate, padCents, formatPriceCompact, formatPriceLong, priceUnitCaption } from "@/lib/utils"
import { folioFor, newestReleaseMonth } from "@/lib/registry"
import { selectFeedback, tapFeedback, successFeedback } from "@/lib/feedback"
import { useCopy } from "@/lib/use-copy"
import { ArrowUpRight, Copy, Check, X, Search, SearchX } from "lucide-react"
import ModelFilterControls from "@/components/model-filter-controls"
import dynamic from "next/dynamic"
import type { Card as DemoCard } from "@/components/stageshow/record-demo-cards"

// Code-split, not deferred: the demo is part of the hero and must be in the
// first HTML, so it keeps server rendering and only its JS moves to its own
// chunk. The stage-show kit then never runs on pages that do not show it.
const RecordDemo = dynamic(() => import("@/components/stageshow/record-demo"))
import { DEFAULT_MODEL_FILTERS, filterModels, hasActiveModelFilters, type ModelFilters } from "@/lib/model-filters"

const COMPANY_ORDER = new Map(Object.keys(companies).map((id, idx) => [id, idx]))
// What the server renders and the first client render agrees on; the real date
// replaces it after mount, so "new" never freezes at the last data update.
const REVISION_NOW_MS = Date.parse(`${datasetRevision.revisedAt}T23:59:59Z`)

type ViewTab = "flagships" | "latest-drops" | "open-weights" | "visual" | "all"

// New Drops is purely date-driven: models released within this window,
// sorted newest-first. No per-lab flags involved.
const NEW_DROPS_WINDOW_DAYS = 30

// The ledger opens on this many rows; the rest are one tap away. Search and
// filters always show every match, and a list only just over the limit is not
// worth hiding.
const COLLAPSED_COUNT = 8

// The index is a scanning surface; the full summary lives on the model page.
// Truncate in the string (not with a CSS clamp) so the row stays one line and
// the text measured is the text painted.
function summarize(raw: string, max = 84): string {
  // The release date is shown beside the name, so a leading "Released Nov 9, 2026;" only repeats it.
  const stripped = raw.replace(/^(released|rolled out|shipped|launched)[^;:]{0,40}[;:]\s*/i, "")
  const text = stripped ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : raw
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 60)).trimEnd()}…`
}

/**
 * The card's context cell is a third of a phone width; an exact count such as
 * 1,048,576 tokens always ends in an ellipsis there. Show the rounded size and
 * leave the exact figure on the datasheet and in the hover title.
 */
function compactContext(tokens: number | undefined, fallback: string): string {
  if (!tokens || tokens <= 0) return fallback.replace(" tokens", "")
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(2))}M`
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K`
  return String(tokens)
}

function isNewDrop(releaseDate: string, now: number): boolean {
  const t = new Date(releaseDate).getTime()
  if (Number.isNaN(t)) return false
  const diffDays = (now - t) / (1000 * 60 * 60 * 24)
  return diffDays >= 0 && diffDays <= NEW_DROPS_WINDOW_DAYS
}

export default function HomeClient({ models, demoCards, quickAnswers }: { models: ModelListItem[]; demoCards: DemoCard[]; quickAnswers?: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState<ViewTab>("flagships")
  const [searchQuery, setSearchQuery] = useState("")
  const [filters, setFilters] = useState<ModelFilters>(DEFAULT_MODEL_FILTERS)
  const [activeModalModel, setActiveModalModel] = useState<ModelListItem | null>(null)
  const modalFolio = folioFor(activeModalModel, models)
  const closeModal = useCallback(() => setActiveModalModel(null), [])
  const { copied: curlCopied, copy: copyCurl } = useCopy(2000)
  const [showAll, setShowAll] = useState(false)
  const [urlRead, setUrlRead] = useState(false)
  const [now, setNow] = useState(REVISION_NOW_MS)
  const trackRef = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ x: number; width: number } | null>(null)
  useEffect(() => setNow(Date.now()), [])
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const measure = () => {
      const tab = track.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (tab) setPill({ x: tab.offsetLeft, width: tab.offsetWidth })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    for (const tab of track.querySelectorAll("button")) observer.observe(tab)
    return () => observer.disconnect()
  }, [activeTab])

  const handleTab = (tab: ViewTab) => {
    // Fire on every tap, even re-tapping the active tab - a button that
    // sometimes silently does nothing feels broken.
    selectFeedback()
    setActiveTab(tab)
    setShowAll(false)
  }

  const openModel = (model: ModelListItem) => {
    tapFeedback()
    setActiveModalModel(model)
  }

  // URL Deep-Linking via ?model= query parameter (clean, no # hash).
  // Also honors ?q= so the WebSite SearchAction target actually filters.
  useEffect(() => {
    const handleUrlQuery = () => {
      const params = new URLSearchParams(window.location.search)
      const modelId = params.get("model")
      const found = modelId ? models.find((m) => m.id === modelId) ?? null : null
      setActiveModalModel(found)
      setSearchQuery(params.get("q") ?? "")
      setUrlRead(true)
    }

    handleUrlQuery()
    window.addEventListener("popstate", handleUrlQuery)
    return () => window.removeEventListener("popstate", handleUrlQuery)
  }, [models])

  // Sync query parameter with modal state (after initial URL read so ?model= is never wiped on mount).
  useEffect(() => {
    if (!urlRead) return
    const url = new URL(window.location.href)
    if (activeModalModel) {
      url.searchParams.set("model", activeModalModel.id)
      window.history.replaceState(null, "", url.pathname + url.search)
    } else if (url.searchParams.has("model")) {
      url.searchParams.delete("model")
      window.history.replaceState(null, "", url.pathname + (url.search ? url.search : ""))
    }
  }, [activeModalModel, urlRead])

  // Global keyboard shortcut: press "/" to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null
      const inEditable =
        active?.tagName === "INPUT" ||
        active?.tagName === "TEXTAREA" ||
        active?.tagName === "SELECT" ||
        active?.isContentEditable
      if (e.key === "/" && !inEditable) {
        e.preventDefault()
        document.getElementById("models-search-input")?.focus()
      } else if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !activeModalModel &&
        searchQuery &&
        !document.querySelector('[role="dialog"][aria-modal="true"]')
      ) {
        setSearchQuery("")
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [searchQuery, activeModalModel])

  // Filter models based on tab & query.
  // New Drops is a purely datewise feed: released in the last
  // NEW_DROPS_WINDOW_DAYS, newest releaseDate first.
  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const searching = q !== ""
    const filtered = models.filter((model) => {
      // A search is global: it must find a non-flagship release such as a
      // latest checkpoint even when the visitor has not switched off the
      // default Flagships tab. Tabs only scope the list when nothing is typed.
      if (!searching) {
        // Flagships tab is the LLM-frontier landing strip: company flagships
        // except pure video generators (they live under the Visual tab).
        if (activeTab === "flagships" && (!model.isCompanyFlagship || model.category === "video")) return false
        if (activeTab === "latest-drops" && !isNewDrop(model.releaseDate, now)) return false
        if (activeTab === "open-weights" && !model.openWeights) return false
        if (activeTab === "visual" && model.category !== "image" && model.category !== "video") return false
      }

      if (searching) {
        const matchName = model.name.toLowerCase().includes(q)
        const matchCompany = model.companyName.toLowerCase().includes(q)
        const matchHighlight = model.highlight.toLowerCase().includes(q)
        const matchCategory = model.categoryLabel.toLowerCase().includes(q)
        const matchModality = model.modalities.some((modality) => modality.toLowerCase().includes(q))
        return matchName || matchCompany || matchHighlight || matchCategory || matchModality
      }

      return true
    })

    const refined = filterModels(filtered, filters)
    if (filters.sort === "default" && activeTab === "flagships") {
      refined.sort(
        (a, b) =>
          (COMPANY_ORDER.get(a.companyId) ?? Number.MAX_SAFE_INTEGER) -
          (COMPANY_ORDER.get(b.companyId) ?? Number.MAX_SAFE_INTEGER),
      )
    }
    if (filters.sort === "default" && activeTab === "latest-drops") {
      refined.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))
    }

    return refined
  }, [activeTab, searchQuery, filters, models, now])

  // Searching or filtering means the visitor asked for matches, so show them all.
  const narrowed = searchQuery.trim() !== "" || hasActiveModelFilters(filters)
  const collapsed = !showAll && !narrowed && filteredModels.length > COLLAPSED_COUNT + 2

  // The hero states how much of the dataset can be traced back to a source.
  const sourceCount = useMemo(
    () => models.reduce((total, model) => total + model.sourceCount, 0),
    [models]
  )

  // Filter counters
  const counts = useMemo(() => {
    return {
      flagships: models.filter((m) => m.isCompanyFlagship && m.category !== "video").length,
      latestDrops: models.filter((m) => isNewDrop(m.releaseDate, now)).length,
      openWeights: models.filter((m) => m.openWeights).length,
      visual: models.filter((m) => m.category === "image" || m.category === "video").length,
      all: models.length,
    }
  }, [models, now])

  // Precompute newest specialized drop per company once instead of sorting per card.
  const latestDropByCompany = useMemo(() => {
    const map = new Map<string, ModelListItem[]>()
    for (const model of models) {
      if (!model.isLatestCheckpoint) continue
      const list = map.get(model.companyId)
      if (list) list.push(model)
      else map.set(model.companyId, [model])
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))
    }
    return map
  }, [models])

  const getSpecializedDrop = (companyId: string, currentId: string) =>
    latestDropByCompany.get(companyId)?.find((m) => m.id !== currentId)

  // Crawler-facing copy stays accurate as labs and releases are added.
  const labNames = Object.values(companies)
    .map((c) => c.name)
    .join(", ")
  const newestMonth = newestReleaseMonth(models)
  const newestReleaseMonthLabel = newestMonth
    ? new Date(`${newestMonth}-02`).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      })
    : ""

  return (
    <>
      <noscript>
        <article style={{ maxWidth: "48rem", margin: "0 auto", padding: "2rem 1.5rem", fontFamily: "var(--font-sans), system-ui, sans-serif", lineHeight: 1.6, color: "var(--fg)" }}>
          <p style={{ fontSize: "1.5rem", fontWeight: 700, lineHeight: 1.3, margin: "0 0 1rem" }}>
            <strong>ModelRegistry: AI model comparison, pricing, context and benchmarks</strong>
          </p>
          <p>
            Official open machine-readable registry of premier frontier artificial intelligence models across {labNames}.
          </p>
          <h2>Active Heavyweight Flagships ({newestReleaseMonthLabel})</h2>
          <ul>
            {models.map((m) => (
              <li key={m.id}>
                <strong>{m.name}</strong> ({m.companyName}) - {m.categoryLabel}. Released: {m.releaseDate}. Context: {m.contextWindow}. Parameters: {m.parameters}. Status: {m.statusBadge}. Summary: {m.highlight}
              </li>
            ))}
          </ul>
        </article>
      </noscript>

      <section className="section page-x pb-0">
        {/* Hero: the claim, one sentence, then the provenance that separates a
            cited registry from another list of models. */}
        <div>
          <h1 className="max-w-[22ch] font-display text-display font-semibold leading-[1.05] text-fg-strong">
            Compare every frontier AI model, with its sources.
          </h1>
          <p className="mt-3 max-w-[52ch] text-title font-normal leading-[1.55] text-fg sm:mt-4 sm:text-title">
            Specs, prices and context limits for {models.length} models. Each record names the lab page it came from and the date it was checked.
          </p>
          <p className="mt-3 text-small tabular-nums text-fg-muted">
            {Object.keys(companies).length} labs · {sourceCount} primary sources · <span className="whitespace-nowrap">revised {formatDate(datasetRevision.revisedAt)}</span>
          </p>
          {quickAnswers}
          <RecordDemo cards={demoCards} />
        </div>
      </section>

      <section className="section page">
        {/* Index: search, filters, then the ledger itself. Each row below is its
            own scroll-reveal wrapper, and a transform makes a stacking context,
            so this block needs its own rank to keep the refine panel above the
            rows instead of behind them. */}
        <TextWithBlur className="relative z-20">
          <div className="mb-2 mt-8 flex flex-col gap-3 md:mt-10 lg:flex-row lg:items-center lg:justify-between">
            {/* Unified Segmented Filter Track - grid-cols-5 so the five tabs
                always fill the track exactly on every screen width (no
                trailing blank space, no squeeze, no scroll). */}
            <div ref={trackRef} className="relative isolate flex h-9 w-full items-center gap-0.5 rounded-lg border border-[var(--field-edge)] bg-[var(--surface-inset)] p-0.5 lg:w-auto lg:shrink-0">
              {pill && (
                <span
                  aria-hidden="true"
                  className="segment-pill ink-solid absolute inset-y-0.5 left-0 -z-10 rounded-md shadow-sm"
                  style={{ translate: `${pill.x}px 0`, width: pill.width }}
                />
              )}
              <button
                onClick={() => handleTab("flagships")}
                aria-pressed={activeTab === "flagships"}
                className={`h-full flex-auto whitespace-nowrap px-2.5 lg:flex-none rounded-md text-small font-sans tracking-tight transition-colors duration-200 select-none cursor-pointer ${
                  activeTab === "flagships"
                    ? pill ? "font-medium text-[color:var(--on-ink)]" : "ink-solid font-medium shadow-sm"
                    : "text-fg-muted hover:text-fg-strong hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                }`}
              >
                Flagships <span className="hidden sm:inline opacity-60 tabular-nums text-caption">{counts.flagships}</span>
              </button>

              <button
                onClick={() => handleTab("latest-drops")}
                aria-pressed={activeTab === "latest-drops"}
                title={`Released in the last ${NEW_DROPS_WINDOW_DAYS} days, newest first`}
                className={`h-full flex-auto whitespace-nowrap px-2.5 lg:flex-none rounded-md text-small font-sans tracking-tight transition-colors duration-200 select-none cursor-pointer ${
                  activeTab === "latest-drops"
                    ? pill ? "font-medium text-[color:var(--on-ink)]" : "ink-solid font-medium shadow-sm"
                    : "text-fg-muted hover:text-fg-strong hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                }`}
              >
                <span className="sm:hidden">New</span><span className="hidden sm:inline">New Drops</span> <span className="hidden sm:inline opacity-60 tabular-nums text-caption">{counts.latestDrops}</span>
              </button>

              <button
                onClick={() => handleTab("open-weights")}
                aria-pressed={activeTab === "open-weights"}
                className={`h-full flex-auto whitespace-nowrap px-2.5 lg:flex-none rounded-md text-small font-sans tracking-tight transition-colors duration-200 select-none cursor-pointer ${
                  activeTab === "open-weights"
                    ? pill ? "font-medium text-[color:var(--on-ink)]" : "ink-solid font-medium shadow-sm"
                    : "text-fg-muted hover:text-fg-strong hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                }`}
              >
                <span className="sm:hidden">Open</span>
                <span className="hidden sm:inline">Open Weights</span> <span className="hidden sm:inline opacity-60 tabular-nums text-caption">{counts.openWeights}</span>
              </button>

              <button
                onClick={() => handleTab("visual")}
                aria-pressed={activeTab === "visual"}
                className={`h-full flex-auto whitespace-nowrap px-2.5 lg:flex-none rounded-md text-small font-sans tracking-tight transition-colors duration-200 select-none cursor-pointer ${
                  activeTab === "visual"
                    ? pill ? "font-medium text-[color:var(--on-ink)]" : "ink-solid font-medium shadow-sm"
                    : "text-fg-muted hover:text-fg-strong hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                }`}
              >
                Visual <span className="hidden sm:inline opacity-60 tabular-nums text-caption">{counts.visual}</span>
              </button>

              <button
                onClick={() => handleTab("all")}
                aria-pressed={activeTab === "all"}
                className={`h-full flex-auto whitespace-nowrap px-2.5 lg:flex-none rounded-md text-small font-sans tracking-tight transition-colors duration-200 select-none cursor-pointer ${
                  activeTab === "all"
                    ? pill ? "font-medium text-[color:var(--on-ink)]" : "ink-solid font-medium shadow-sm"
                    : "text-fg-muted hover:text-fg-strong hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                }`}
              >
                All <span className="hidden sm:inline opacity-60 tabular-nums text-caption">{counts.all}</span>
              </button>
            </div>

            {/* Search: the primary action of the page. */}
            <div className="relative w-full lg:ml-3 lg:min-w-0 lg:flex-1">
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-muted"
              />
              <input
                id="models-search-input"
                type="search"
                aria-label="Search models or labs"
                name="model-filter"
                autoComplete="off"
                spellCheck={false}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search models"
                className="no-native-clear h-9 w-full rounded-lg border border-[var(--field-edge)] bg-[var(--surface-field)] pl-8 pr-20 text-small font-sans text-fg-strong transition-colors duration-150 placeholder:text-fg-muted focus:border-accent-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/20 disabled:cursor-not-allowed disabled:opacity-60"
              />
              <ModelFilterControls
                filters={filters}
                onChange={setFilters}
                className="absolute right-1 top-1/2 z-30 -translate-y-1/2"
              />
              {searchQuery && (
                <button
                  onClick={() => {
                    tapFeedback()
                    setSearchQuery("")
                  }}
                  aria-label="Clear search"
                  className="absolute right-11 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-fg-muted transition-colors hover:bg-black/[0.06] hover:text-black dark:hover:bg-white/[0.08] dark:hover:text-white"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
          {/* The rule closes the count only where the list is a ledger; above lg the rows are cards, and a rule a few pixels over a rounded card looks like a mistake. */}
          <div className="mb-1 flex items-center justify-between pb-2 pt-2 lg:rule-b lg:pb-3">
            <p aria-live="polite" className="text-small font-sans tabular-nums text-fg-muted">
              {collapsed
                ? `Showing ${COLLAPSED_COUNT} of ${filteredModels.length} models`
                : `${filteredModels.length} ${filteredModels.length === 1 ? "model" : "models"} shown`}
              {searchQuery.trim() && (
                <span> for &ldquo;{searchQuery.trim()}&rdquo;</span>
              )}
            </p>
          </div>
        </TextWithBlur>

        {/* Technical Ledger Manifest */}
        <div className="list-hover-group flex flex-col gap-2.5 sm:gap-0 lg:divide-y lg:divide-black/10 lg:dark:divide-white/[0.06]">
          {filteredModels.length === 0 ? (
            <div className="py-14 px-6 text-center tile">
              <div className="mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-fg-muted">
                <SearchX size={16} />
              </div>
              <p className="text-body font-medium text-fg-strong">
                {activeTab === "latest-drops" && !searchQuery.trim()
                  ? "No new drops in the last 30 days"
                  : "No models match your filter"}
              </p>
              <p className="mt-1 text-small font-sans text-fg-muted">
                {searchQuery.trim()
                  ? `Nothing found for "${searchQuery.trim()}". Try a lab, model, or capability.`
                  : "Try a different tab - the full index is one click away."}
              </p>
              {(searchQuery.trim() || activeTab !== "all" || hasActiveModelFilters(filters)) && (
                <button
                  onClick={() => {
                    tapFeedback()
                    setSearchQuery("")
                    setFilters(DEFAULT_MODEL_FILTERS)
                    setActiveTab("all")
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-[var(--surface-raised)] dark:bg-white/[0.04] px-3 py-1.5 text-small font-medium text-fg-strong hover:border-accent/50 hover:text-accent-ink transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer"
                >
                  <X size={12} />
                  Clear filter
                </button>
              )}
            </div>
          ) : (
            filteredModels.map((model, index) => {
              const specializedDrop = getSpecializedDrop(model.companyId, model.id)

              return (
                // Rows past the limit stay in the page (so find-in-page and crawlers still see them) but are not shown.
                <TextWithBlur key={model.id} className={collapsed && index >= COLLAPSED_COUNT ? "hidden" : ""}>
                  <div
                    className={[
                      "w-full transition-colors duration-150",
                      // Mobile: true card
                      "rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-[var(--surface-raised)] p-4 shadow-sm",
                      // Desktop ledger row only where there is room for the
                      // summary and the specs side by side.
                      "lg:rounded-xl lg:border-0 lg:shadow-none lg:bg-transparent lg:dark:bg-transparent lg:p-0 lg:mx-0 lg:px-3 lg:py-4",
                      "lg:hover:bg-[var(--tile)] lg:hover:shadow-sm",
                    ].join(" ")}
                  >
                    <button
                      type="button"
                      onClick={() => openModel(model)}
                      aria-label={`View details for ${model.name}`}
                      className="group block w-full cursor-pointer text-left"
                    >
                    {/* Card layout below the wide ledger breakpoint */}
                    <div className="lg:hidden">
                      {/* Lab + date */}
                      <div className="flex items-center gap-1.5 text-caption font-sans mb-1.5 min-w-0">
                        <span className="min-w-0 truncate font-semibold text-fg-muted">
                          {model.companyName}
                        </span>
                        <time
                          dateTime={model.releaseDate}
                          className="ml-auto tabular-nums text-fg-muted shrink-0"
                        >
                          {formatDate(model.releaseDate)}
                        </time>
                      </div>

                      {/* Title + badge */}
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <span className="font-display font-semibold text-title leading-snug text-fg-strong min-w-0">
                          {model.name}
                        </span>
                      </div>

                      <p className="text-small font-normal text-fg-muted leading-relaxed line-clamp-2">
                        {summarize(model.highlight)}
                      </p>

                      {/* Spec strip */}
                      <div className="tile mt-3 grid grid-cols-3 divide-x divide-black/[0.06] dark:divide-white/[0.06] py-2">
                        <div className="px-2.5 min-w-0">
                          <p className="text-caption font-sans font-medium text-fg-muted">
                            {model.pricingUnit ? priceUnitCaption(model) : "Input / 1M"}
                          </p>
                          <p
                            className="text-small font-sans font-semibold tabular-nums text-fg-strong mt-0.5 truncate"
                            title={padCents(formatPriceLong(model))}
                          >
                            {padCents(formatPriceCompact(model))}
                          </p>
                        </div>
                        <div className="px-2.5 min-w-0">
                          <p className="text-caption font-sans font-medium text-fg-muted">
                            Context
                          </p>
                          <p
                            className="text-small font-sans font-semibold tabular-nums text-fg-strong mt-0.5 truncate"
                            title={model.contextWindow}
                          >
                            {compactContext(model.contextWindowTokens, model.contextWindow)}
                          </p>
                        </div>
                        <div className="px-2.5 min-w-0">
                          <p className="text-caption font-sans font-medium text-fg-muted">
                            Access
                          </p>
                          <p className="text-small font-sans font-semibold text-fg-strong mt-0.5 truncate">
                            {model.openWeights ? "Open" : "API"}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Desktop ledger row (lg and up): name and facts on one line, summary below. */}
                    <div className="hidden lg:block">
                      <div className="flex items-baseline gap-3">
                        <span className="min-w-0 truncate font-display text-title font-semibold text-fg-strong transition-colors duration-150 group-hover:text-accent-ink">
                          {model.name}
                        </span>
                        <span className="shrink-0 text-small text-fg-muted">{model.companyName}</span>
                        <span className="ml-auto shrink-0 text-small tabular-nums text-fg">
                          {padCents(formatPriceLong(model))}
                        </span>
                        <time dateTime={model.releaseDate} className="w-28 shrink-0 text-right text-small tabular-nums text-fg-muted">
                          {formatDate(model.releaseDate)}
                        </time>
                        <ArrowUpRight
                          size={14}
                          aria-hidden="true"
                          className="shrink-0 self-center text-fg-muted opacity-50 transition-[opacity,transform,color] duration-150 group-hover:translate-x-px group-hover:-translate-y-px group-hover:text-accent-ink group-hover:opacity-100"
                        />
                      </div>
                      <p className="mt-1 truncate pr-8 text-small text-fg-muted">
                        <span className="text-fg">{model.categoryLabel}</span>
                        <span aria-hidden="true"> · </span>
                        {summarize(model.highlight)}
                      </p>
                    </div>
                    </button>
                    {specializedDrop && activeTab === "flagships" && (
                      <p className="mt-2.5 truncate text-small font-sans text-fg-muted lg:mt-1">
                        Latest release:{" "}
                        <Link
                          href={`/models/${specializedDrop.id}`}
                          title={`${specializedDrop.name} (${specializedDrop.categoryLabel})`}
                          className="font-medium text-fg underline underline-offset-2 hover:text-accent-ink"
                        >
                          {specializedDrop.name}
                        </Link>{" "}
                        <span className="hidden sm:inline">({specializedDrop.categoryLabel})</span>
                      </p>
                    )}
                  </div>
                </TextWithBlur>
              )
            })
          )}
          {!narrowed && filteredModels.length > COLLAPSED_COUNT + 2 && (
            <div className="flex justify-center pt-3 lg:pb-3">
              <button
                type="button"
                aria-expanded={!collapsed}
                onClick={() => {
                  tapFeedback()
                  setShowAll((value) => !value)
                }}
                className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-[var(--field-edge)] bg-[var(--surface-raised)] px-4 text-small font-medium text-fg-strong transition-[color,border-color,transform] hover:border-accent/50 hover:text-accent-ink"
              >
                {collapsed ? `Show all ${filteredModels.length}` : "Show fewer"}
              </button>
            </div>
          )}
          {/* Bottom ledger rule (desktop only - narrower screens use cards) */}
          <div className="hidden border-t border-black/10 lg:block dark:border-white/[0.08]" />
        </div>

        {/* Use the data: the same tile surface, laid out as four endpoints. */}
        <TextWithBlur>
          <section aria-labelledby="data-heading" className="mt-16">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="data-heading" className="font-display text-heading font-semibold text-fg-strong">
                Use the data
              </h2>
              <Link href="/docs" className="shrink-0 text-small font-medium text-accent-ink underline-offset-4 hover:underline">
                API docs
              </Link>
            </div>
            <p className="mt-1 text-small text-fg-muted">Free, no key. The same records as this page.</p>
            <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "JSON API", path: "/api/v1/models" },
                { label: "RSS feed", path: "/rss.xml" },
                { label: "For AI agents", path: "/llms.txt" },
              ].map((item) => (
                <li key={item.path}>
                  <a
                    href={item.path}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tile-link group block h-full px-3.5 py-3"
                  >
                    <span className="flex items-center justify-between gap-2 text-body font-semibold text-fg-strong transition-colors group-hover:text-accent-ink">
                      {item.label}
                      <ArrowUpRight size={14} aria-hidden="true" className="shrink-0 text-fg-muted" />
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-small text-fg-muted">{item.path}</span>
                  </a>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyCurl("curl -s https://modelregistry.tirup.in/latest")
                    if (ok) successFeedback()
                  }}
                  className="tile-link group block h-full w-full cursor-pointer px-3.5 py-3 text-left"
                >
                  <span className="flex items-center justify-between gap-2 text-body font-semibold text-fg-strong transition-colors group-hover:text-accent-ink">
                    Terminal
                    {curlCopied ? (
                      <Check size={14} aria-hidden="true" className="shrink-0 text-good" />
                    ) : (
                      <Copy size={14} aria-hidden="true" className="shrink-0 text-fg-muted" />
                    )}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-small text-fg-muted">{curlCopied ? "Copied" : "curl -s …/latest"}</span>
                </button>
              </li>
            </ul>
          </section>
        </TextWithBlur>
      </section>

      {/* Technical Spec Inspection Drawer */}
      <ModelDetailsModal
        model={activeModalModel}
        onClose={closeModal}
        folio={modalFolio.folio}
        folioId={modalFolio.folioId}
      />
    </>
  )
}
