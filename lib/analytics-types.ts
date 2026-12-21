/**
 * Shared shapes for the /analytics page and its PostHog query route.
 *
 * No secrets or server-only code live here. The dashboard imports what it
 * needs from this module, and lib/posthog-query.ts turns PostHog's rows into
 * these shapes on the server.
 */

export const ANALYTICS_RANGE_DAYS = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
} as const

export type AnalyticsRange = keyof typeof ANALYTICS_RANGE_DAYS

export const ANALYTICS_RANGES = ["7d", "30d", "90d"] as const satisfies readonly AnalyticsRange[]

/** The page opens on the last week; it is the range people check day to day. */
export const DEFAULT_ANALYTICS_RANGE: AnalyticsRange = "7d"

export function isAnalyticsRange(value: string | null | undefined): value is AnalyticsRange {
  return typeof value === "string" && value in ANALYTICS_RANGE_DAYS
}

/**
 * How long one /api/analytics payload may be served: the CDN cache and the
 * server memory cache share this window, so PostHog is re-queried at most
 * once per range per window per cold isolate instead of per visitor.
 */
export const ANALYTICS_CACHE_SECONDS = 1800

export interface AnalyticsMetric {
  value: number
  previous: number
}

export interface AnalyticsPoint {
  /** UTC calendar day, YYYY-MM-DD. */
  date: string
  visitors: number
  pageviews: number
}

export interface AnalyticsPageRow {
  /** Cleaned route template, for example /models/[id]. */
  route: string
  label: string
  views: number
  /** Set only when the route is a concrete page that can be linked. */
  href?: string
}

export interface AnalyticsSourceRow {
  name: string
  views: number
}

export interface AnalyticsEventRow {
  event: string
  label: string
  count: number
}

export interface AnalyticsPayload {
  ok: true
  range: AnalyticsRange
  days: number
  generatedAt: string
  cacheSeconds: number
  totals: {
    visitors: AnalyticsMetric
    pageviews: AnalyticsMetric
    sessions: AnalyticsMetric
  }
  series: AnalyticsPoint[]
  pages: AnalyticsPageRow[]
  sources: AnalyticsSourceRow[]
  events: AnalyticsEventRow[]
}

export type AnalyticsErrorCode =
  | "invalid_range"
  | "not_configured"
  | "rate_limited"
  | "timeout"
  | "upstream_unavailable"

export interface AnalyticsErrorPayload {
  ok: false
  error: AnalyticsErrorCode
}
