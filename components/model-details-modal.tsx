"use client"

import ExitGhost from "@/components/exit-ghost"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import type { ModelListItem } from "@/lib/model-list"
import { formatPriceLong, formatDate, splitValue } from "@/lib/utils"
import {
  X,
  ExternalLink,
  Layers,
  Cpu,
  DollarSign,
  ShieldCheck,
  Check,
  Link2,
  Terminal,
  Share2,
} from "lucide-react"
import dynamic from "next/dynamic"
import ModelEvidence from "./model-evidence"
import { tapFeedback, successFeedback } from "@/lib/feedback"
import { useCopy } from "@/lib/use-copy"

// The card studio is heavy (canvas drawing); it downloads when it is first opened.
const ShareCardModal = dynamic(() => import("@/components/share-card-modal").then((m) => m.ShareCardModal), { ssr: false })

interface ModelDetailsModalProps {
  model: ModelListItem | null
  onClose: () => void
  // Dossier folio, derived where the dataset lives (see lib/registry).
  folio: string
  folioId: string
}

export default function ModelDetailsModal({ model, onClose, folio, folioId }: ModelDetailsModalProps) {
  const { copied, copy, reset } = useCopy(2000)
  const [isShareStudioOpen, setIsShareStudioOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const shareOpenRef = useRef(false)
  const onCloseRef = useRef(onClose)
  const dismissedRef = useRef(false)
  shareOpenRef.current = isShareStudioOpen
  onCloseRef.current = onClose

  // Reset transient modal state whenever the inspected model changes or closes.
  useEffect(() => {
    setIsShareStudioOpen(false)
    reset()
    dismissedRef.current = false
  }, [model?.id, reset])

  // Prevent background scroll and support ESC key.
  // Saves the page scroll position on open and restores it on explicit close,
  // so dismissing the popup never sends the user back to the top (and clicking
  // the permalink never restores the previous page scroll).
  useEffect(() => {
    if (!model) return

    // Keyboard users: focus moves into the dialog when it opens, Tab stays
    // inside it, and focus returns to the control that opened it on close.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusables = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => el.getClientRects().length > 0)
    const focusTimer = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 0)

    const handleKeyDown = (e: KeyboardEvent) => {
      // Let the share studio own Escape and Tab while it is open.
      if (shareOpenRef.current) return
      if (e.key === "Escape") {
        e.preventDefault()
        dismissedRef.current = true
        onCloseRef.current()
        return
      }
      if (e.key !== "Tab") return
      const items = focusables()
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      } else if (!panelRef.current?.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }

    const scrollY = window.scrollY
    const prevBodyOverflow = document.body.style.overflow
    const html = document.documentElement
    const prevHtmlScrollBehavior = html.style.scrollBehavior

    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", handleKeyDown)

    return () => {
      window.clearTimeout(focusTimer)
      document.body.style.overflow = prevBodyOverflow
      window.removeEventListener("keydown", handleKeyDown)
      if (dismissedRef.current) {
        // Bypass `scroll-behavior: smooth` so the restore is instant, not animated
        html.style.scrollBehavior = "auto"
        window.scrollTo(0, scrollY)
        html.style.scrollBehavior = prevHtmlScrollBehavior
      }
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [model])

  if (!model) return null

  const handleCopyLink = async () => {
    const url = `${window.location.origin}/models/${model.id}`
    const ok = await copy(url)
    if (ok) successFeedback()
  }

  const handleClose = () => {
    tapFeedback()
    dismissedRef.current = true
    onClose()
  }

  return (
    <>
    <ExitGhost>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/55 backdrop-blur-sm dialog-scrim"
      onClick={handleClose}
    >
      <div className="min-h-full flex justify-center p-3 sm:p-6">
      <div
        ref={panelRef}
        tabIndex={-1}
        className="dialog-panel relative m-auto w-full max-w-2xl outline-none bg-[var(--surface-raised)] dark:bg-[var(--surface-raised)] border border-black/10 dark:border-white/[0.08] rounded-2xl shadow-xl p-4 sm:p-7 sm:max-h-[92dvh] sm:overflow-y-auto sm:overscroll-contain transition-colors duration-150 ease-out"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div className="flex items-center justify-between gap-2 rule-b pb-3 mb-4 sm:mb-5">
          <div className="flex items-center gap-1.5 sm:gap-2 text-caption font-sans text-accent-ink min-w-0">
            <Terminal size={13} className="shrink-0" />
            <span className="font-medium sm:hidden">Datasheet</span>
            <span className="hidden font-medium sm:inline">Datasheet</span>
            <span className="hidden truncate font-mono text-small text-fg-muted sm:inline">
              {model.id}
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <Link
              href={`/models/${model.id}`}
              title="Open full dedicated page"
              aria-label="Open full dedicated page"
              className="inline-flex items-center justify-center min-w-8 min-h-8 gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded border border-black/10 dark:border-white/[0.08] hover:border-accent/50 hover:text-accent-ink text-caption font-sans text-fg-muted transition-colors duration-150 cursor-pointer"
            >
              <ExternalLink size={11} className="sm:w-3 sm:h-3" />
              <span className="hidden sm:inline">Permalink</span>
            </Link>

            <button
              onClick={() => {
                tapFeedback()
                setIsShareStudioOpen(true)
              }}
              title="Export Instagram Story / Social Card"
              aria-label="Export share card"
              className="inline-flex items-center justify-center min-w-8 min-h-8 gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded border border-black/10 dark:border-white/[0.08] hover:border-accent/50 hover:text-accent-ink text-caption font-sans text-fg-muted transition-colors duration-150 cursor-pointer"
            >
              <Share2 size={11} className="sm:w-3 sm:h-3" />
              <span className="hidden sm:inline">Export card</span>
              <span className="sm:hidden">Share</span>
            </button>

            <button
              onClick={handleCopyLink}
              title="Copy shareable link"
              aria-label="Copy shareable link"
              className="inline-flex items-center justify-center min-w-8 min-h-8 p-1.5 rounded-md text-fg-muted hover:text-accent-ink hover:bg-black/5 dark:hover:bg-white/[0.06] transition-colors duration-150 cursor-pointer"
            >
              {copied ? <Check size={15} className="text-good" /> : <Link2 size={15} />}
            </button>

            <button
              onClick={handleClose}
              aria-label="Close dialog"
              className="inline-flex items-center justify-center min-w-8 min-h-8 p-1.5 rounded-md text-fg-muted hover:text-fg-strong hover:bg-black/5 dark:hover:bg-white/[0.06] transition-colors duration-150 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Lab info & Release Stamp */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2.5 text-small font-sans">
          <span className="font-medium text-fg">
            {model.companyName}
          </span>
          <span className="text-fg-muted dark:text-white/20 select-none">/</span>
          <span className="text-fg-muted">
            Released {formatDate(model.releaseDate)}
          </span>
        </div>

        {/* Model Title & SOTA Badge */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-3">
          <h2 id="modal-title" className="text-headline font-display font-semibold text-fg-strong">
            {model.name}
          </h2>
          <span className="text-caption font-sans px-2 py-0.5 rounded border border-accent/40 text-accent-ink bg-accent/5 font-medium">
            {model.statusBadge}
          </span>
        </div>

        {/* Description Highlight */}
        <p className="text-small sm:text-body font-normal text-fg leading-relaxed mb-5 sm:mb-6">
          {model.highlight}
        </p>

        {/* Key Hardware Specs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 mb-5 sm:mb-6 text-small font-sans">
          <div className="tile p-3 min-w-0">
            <div className="flex items-center gap-1.5 text-fg-muted mb-1.5 text-caption font-medium min-w-0">
              <Layers size={12} className="text-accent-ink shrink-0" />
              <span className="truncate">Context</span>
            </div>
            <p className="tabular-nums text-small sm:text-body font-semibold text-fg-strong leading-tight">
              {model.contextWindow}
            </p>
          </div>

          <div className="tile p-3 min-w-0">
            <div className="flex items-center gap-1.5 text-fg-muted mb-1.5 text-caption font-medium min-w-0">
              <Cpu size={12} className="text-accent-ink shrink-0" />
              <span className="truncate">Architecture</span>
            </div>
            <p className="tabular-nums text-small sm:text-body font-semibold text-fg-strong leading-tight break-words">
              {model.parameters}
            </p>
          </div>

          <div className="tile p-3 col-span-2 sm:col-span-1 min-w-0">
            <div className="flex items-center gap-1.5 text-fg-muted mb-1.5 text-caption font-medium min-w-0">
              <DollarSign size={12} className="text-accent-ink shrink-0" />
              <span className="truncate">{model.pricingUnit ? "Official API" : "Official API / 1M"}</span>
            </div>
            <div className="tabular-nums text-small sm:text-body font-semibold text-fg-strong leading-tight">
              <span>
                {formatPriceLong(model)}
              </span>
              {model.openWeights && (
                <span className="block text-caption font-sans text-fg-muted font-normal mt-0.5">
                  + Weights Free to Self-Host
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Verified Benchmarks Section */}
        {Object.keys(model.benchmarks).length > 0 && (
          <div className="tile mb-6 p-3 sm:p-4">
            <h3 className="text-caption font-sans text-fg-muted font-semibold mb-1">
              Published benchmarks · lab-reported
            </h3>
            <p className="text-caption font-sans text-fg-muted mb-3">
              Vendor-published figures, not independently reproduced.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
              {(
                [
                  ["SWE-bench", model.benchmarks.sweBench],
                  ["Terminal-Bench", model.benchmarks.terminalBench],
                  ["AIME 2024", model.benchmarks.aime2024],
                  ["MMLU-Pro", model.benchmarks.mmluPro],
                  ["GPQA Diamond", model.benchmarks.gpqa],
                ] as const
              )
                .filter(([, v]) => Boolean(v))
                .map(([label, value], i) => {
                  const pct = Math.min(100, Math.max(0, parseFloat(String(value)) || 0))
                  return (
                    <div
                      key={label}
                      className="p-2.5 rounded-lg border border-black/5 dark:border-white/[0.06] bg-[var(--surface-raised)] dark:bg-[var(--surface-hover)] shadow-sm hover:border-accent/30 transition-colors duration-150 cursor-default min-w-0"
                    >
                      <span className="text-caption font-sans font-semibold text-fg-muted block mb-1 break-words">
                        {label}
                      </span>
                      <span
                        className={`block text-body sm:text-title font-sans font-semibold tabular-nums leading-snug break-words ${
                          i === 0 ? "text-accent-ink" : "text-fg-strong"
                        }`}
                      >
                        {splitValue(String(value)).head}
                      </span>
                      {splitValue(String(value)).note && (
                        <span className="mt-0.5 block text-caption text-fg-muted break-words">{splitValue(String(value)).note}</span>
                      )}
                      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                        <span
                          className={`block h-full rounded-full ${i === 0 ? "bg-accent" : "bg-black/30 dark:bg-white/30"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                    </div>
                  )
                })}
            </div>
          </div>
        )}

        {/* Shipped Variants (e.g. API twins) */}
        {model.variants && model.variants.length > 0 && (
          <div className="mb-6">
            <h3 className="text-small font-sans text-fg-muted font-medium mb-2.5">
              Shipped variants
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {model.variants.map((variant) => (
                <div
                  key={variant.name}
                  className="tile-link p-2.5 duration-150 cursor-default"
                >
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="text-small font-sans font-medium text-fg-strong">
                      {variant.name}
                    </span>
                    <span className="text-caption font-sans px-1 py-px rounded border border-black/10 dark:border-white/10 text-fg-muted dark:text-white/55">
                      {variant.role}
                    </span>
                  </div>
                  <p className="text-caption font-sans text-fg-muted leading-relaxed">
                    {variant.detail}
                  </p>
                  <p className="text-caption font-sans tabular-nums text-fg-strong font-medium mt-1">
                    {variant.pricingNote}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Modalities & License */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-3.5 rule-t mb-6 text-small font-sans text-fg-muted">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="text-fg-muted shrink-0">Modalities</span>
            <div className="flex flex-wrap gap-1">
              {model.modalities.map((m) => (
                <span
                  key={m}
                  className="chip whitespace-nowrap"
                >
                  {m}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <ShieldCheck size={13} className="opacity-40 shrink-0" />
            <span className="text-caption text-fg-muted break-words">{model.license}</span>
          </div>
        </div>

        {/* Action Links */}
        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 sm:gap-2.5">
          {model.links.announcement && (
            <a
              href={model.links.announcement}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex w-full sm:w-auto items-center justify-center gap-1.5 text-small font-sans font-medium px-3.5 py-2 rounded-md ink-solid hover:bg-accent dark:hover:bg-accent dark:hover:text-white transition-colors duration-150 cursor-pointer"
            >
              <span>Lab announcement</span>
              <ExternalLink size={12} className="opacity-60" />
            </a>
          )}
          {model.links.playground && (
            <a
              href={model.links.playground}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex w-full sm:w-auto items-center justify-center gap-1.5 text-small font-sans font-medium px-3.5 py-2 rounded-md border border-black/10 dark:border-white/[0.08] hover:border-accent hover:text-accent-ink transition-colors duration-150 text-fg-strong cursor-pointer"
            >
              <span>Open playground</span>
              <ExternalLink size={12} className="opacity-60" />
            </a>
          )}
          {model.links.weights && (
            <a
              href={model.links.weights}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex w-full sm:w-auto items-center justify-center gap-1.5 text-small font-sans font-medium px-3.5 py-2 rounded-md border border-black/10 dark:border-white/[0.08] hover:border-accent hover:text-accent-ink transition-colors duration-150 text-fg-strong cursor-pointer"
            >
              <span>Hugging Face weights</span>
              <ExternalLink size={12} className="opacity-60" />
            </a>
          )}

          <button
            onClick={() => {
              tapFeedback()
              setIsShareStudioOpen(true)
            }}
            className="group inline-flex w-full sm:w-auto col-span-full min-[400px]:col-span-2 sm:col-span-1 items-center justify-center gap-1.5 text-small font-sans font-medium px-3.5 py-2 rounded-md border border-accent/40 bg-accent/10 text-accent-ink hover:bg-accent hover:text-white dark:hover:text-black transition-colors duration-150 cursor-pointer"
          >
            <Share2 size={12} />
            <span>Share story or card</span>
          </button>
        </div>

        <ModelEvidence id={model.id} />
      </div>
      </div>
    </div>
    </ExitGhost>

    {isShareStudioOpen && (
      <ShareCardModal
        model={model}
        isOpen={isShareStudioOpen}
        onClose={() => setIsShareStudioOpen(false)}
        folio={folio}
        folioId={folioId}
      />
    )}
    </>
  )
}
