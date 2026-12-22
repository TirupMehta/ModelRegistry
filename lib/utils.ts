import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import type { ModelItem } from '@/data/models'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * JSON serializer for <script type="application/ld+json"> blocks.
 * Escapes `<` so a `</script>` sequence inside data can never break out of
 * the script tag. Output is byte-identical to JSON.stringify otherwise.
 */
export function safeJsonLd(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c")
}

/** Currency symbol for a model's published price. Prices are never converted between currencies. */
export function priceSymbol(model: Pick<ModelItem, 'pricingCurrency'>): string {
  if (model.pricingCurrency === 'INR') return '₹'
  if (model.pricingCurrency === 'CNY') return '¥'
  return '$'
}

/** True when the price is in US dollars, so it can be ranked and compared with other USD prices. */
export function isUsdPriced(model: Pick<ModelItem, 'pricingCurrency'>): boolean {
  return !model.pricingCurrency
}

/**
 * Unit-aware pricing label. Token-priced models render the classic
 * "$X in / $Y out" (per 1M tokens); visual models with a pricingUnit
 * (e.g. "per second") collapse equal rates to "$X per second".
 */
export function formatPrice(model: Pick<ModelItem, 'pricing' | 'pricingUnit' | 'pricingCurrency' | 'openWeights'>): string {
  const { input, output } = model.pricing
  const s = priceSymbol(model)
  if (model.pricingUnit) {
    const base = input === output ? `${s}${input}` : `${s}${input} in / ${s}${output}`
    return `${base} ${model.pricingUnit}`
  }
  const base = `${s}${input} in / ${s}${output} out`
  return model.openWeights ? `${base} (Open)` : base
}

/** Trim float noise without changing a price's precision. */
function rate(value: number): string {
  if (value === 0) return "0"
  return value >= 0.01 ? String(Number(value.toFixed(4))) : String(Number(value.toPrecision(3)))
}

/**
 * Per-second audio and session rates under one cent are hard to read ($0.000833
 * per second). When the equal input/output rate reaches one cent per minute, use
 * the minute as the displayed unit and keep the per-second figure in the long
 * label; video per-second rates and transcription pairs stay as published.
 */
function showsPerMinute(model: Pick<ModelItem, 'pricing' | 'pricingUnit'>): boolean {
  if (model.pricingUnit !== 'per second') return false
  const { input, output } = model.pricing
  return input === output && input > 0 && input < 0.01 && input * 60 >= 0.01
}

/** Caption for a compact price cell: "Input / 1M", "Per minute" or "Per second". */
export function priceUnitCaption(model: Pick<ModelItem, 'pricing' | 'pricingUnit'>): string {
  if (!model.pricingUnit) return 'Input / 1M'
  if (showsPerMinute(model)) return 'Per minute'
  return model.pricingUnit.replace(/^per /, 'Per ')
}

/** Compact value for a narrow stat cell; the full label stays in formatPriceLong. */
export function formatPriceCompact(model: Pick<ModelItem, 'pricing' | 'pricingUnit' | 'pricingCurrency'>): string {
  const s = priceSymbol(model)
  if (!model.pricingUnit) return model.pricing.input === 0 ? 'Free' : `${s}${rate(model.pricing.input)}`
  if (showsPerMinute(model)) return `${s}${(model.pricing.input * 60).toFixed(2)}`
  return `${s}${rate(model.pricing.input)}`
}

/** One-line price label that keeps the native unit and adds a readable minute rate. */
export function formatPriceLong(model: Pick<ModelItem, 'pricing' | 'pricingUnit' | 'pricingCurrency' | 'openWeights'>): string {
  if (!model.pricingUnit) return formatPrice(model)
  if (showsPerMinute(model)) {
    const s = priceSymbol(model)
    return `${s}${(model.pricing.input * 60).toFixed(2)} per minute (${s}${rate(model.pricing.input)} per second)`
  }
  return formatPrice(model)
}

const BENCHMARK_LABELS: Record<string, string> = {
  terminalBench: "Terminal-Bench",
  sweBench: "SWE-bench",
  mmluPro: "MMLU-Pro",
  aime2024: "AIME 2024",
  gpqa: "GPQA",
}

/**
 * Pretty display name for a benchmark key, in the same priority language
 * used by the social-card studio and the OG image route. Single source of
 * truth - both surfaces previously carried their own copy of this mapping.
 * Unknown keys fall back to the key itself, never to a mislabelled "GPQA".
 */
export function benchPretty(key: string): string {
  return BENCHMARK_LABELS[key] ?? key
}

/**
 * Parse a plain YYYY-MM-DD release date as a LOCAL date, not UTC.
 * `new Date("2026-09-01")` is midnight UTC; in the Americas that instant
 * lands on Aug 31 local, so "Sep 1, 2026" could render as "Aug 31, 2026".
 */
export function parseLocalDate(dateString: string): Date {
  const [y, m, d] = dateString.split("-").map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

export function formatDate(dateString: string): string {
  try {
    return parseLocalDate(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  } catch {
    return dateString
  }
}

/** Strict YYYY-MM-DD calendar validation (rejects rollovers like 2026-02-31). */
export function isIsoCalendarDate(dateString: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return false
  const ms = Date.parse(`${dateString}T00:00:00Z`)
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === dateString
}

/** Decode a URL path segment safely, returning null on malformed percent-encoding. */
export function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

export function getRelativeTimeString(dateString: string): string {
  try {
    if (!isIsoCalendarDate(dateString)) return ''
    const [y, m, d] = dateString.split("-").map(Number)
    const now = new Date()
    // Compare UTC midnight calendar dates so DST transitions (23h/25h days) never shift the day count.
    const dateUtc = Date.UTC(y, m - 1, d)
    const nowUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    const diffDays = Math.floor((nowUtc - dateUtc) / (1000 * 60 * 60 * 24))

    if (diffDays <= 0) return 'Today'
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return `${diffDays}d ago`
    if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
    if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`
    return `${Math.floor(diffDays / 365)}y ago`
  } catch {
    return ''
  }
}

/** A summary that opens with "Released Nov 9, 2026;" repeats the date shown beside it. Drop that lead-in. */
export function withoutReleasePrefix(text: string): string {
  const stripped = text.replace(/^(released|rolled out|shipped|launched)[^;:]{0,40}[;:]\s*/i, "")
  return stripped ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : text
}

/** "57.0% (Terminal-Bench 4.1, cheating-adjusted)" -> headline "57.0%", note "Terminal-Bench 4.1, cheating-adjusted". */
export function splitValue(text: string): { head: string; note: string } {
  const open = text.indexOf(" (")
  if (open < 0) return { head: text, note: "" }
  return { head: text.slice(0, open), note: text.slice(open + 2).replace(/[)]$/, "") }
}

/** For on-screen prices: a lone decimal reads as money ("$0.3" -> "$0.30"). Machine outputs keep the raw figure. */
export function padCents(label: string): string {
  return label.replace(/([$₹€£¥]\d+\.\d)(?!\d)/g, "$10")
}
