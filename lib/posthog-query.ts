import { readEnv } from "@/lib/env"
import { routeTemplate } from "@/lib/analytics"
import {
  ANALYTICS_CACHE_SECONDS,
  ANALYTICS_RANGE_DAYS,
  type AnalyticsEventRow,
  type AnalyticsPageRow,
  type AnalyticsPayload,
  type AnalyticsPoint,
  type AnalyticsRange,
  type AnalyticsSourceRow,
} from "@/lib/analytics-types"

/**
 * Server-only PostHog analytics reader for /analytics.
 *
 * The browser project token (phc_...) can only ingest events. Reading them
 * needs a personal API key with Query Read permission plus the project id,
 * both server-side secrets. Neither is ever sent to the client or logged.
 *
 * Queries use the HogQL query endpoint with fixed, validated SQL. The route
 * caches its response at the CDN for thirty minutes, so ordinary traffic runs
 * five small queries per range per cache window, not per visitor.
 */

const QUERY_TIMEOUT_MS = 8000

export class PostHogQueryError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "PostHogQueryError"
    this.status = status
  }
}

function config(): { key: string; projectId: string } | null {
  const key = readEnv("POSTHOG_PERSONAL_API_KEY")?.trim()
  const projectId = readEnv("POSTHOG_PROJECT_ID")?.trim()
  if (!key || !projectId) return null
  return { key, projectId }
}

export function isPostHogQueryConfigured(): boolean {
  return config() !== null
}

/**
 * PostHog's app host (where /api/projects/:id/query/ lives). Derived from the
 * ingestion host so US and EU projects work without extra configuration, and
 * overridable for self-hosted installs or local tests.
 */
export function posthogAppHost(): string {
  const explicit = readEnv("POSTHOG_API_HOST")?.trim().replace(/\/+$/, "")
  if (explicit) return explicit

  const ingestHost = (readEnv("NEXT_PUBLIC_POSTHOG_HOST") || "https://us.i.posthog.com")
    .trim()
    .replace(/\/+$/, "")
  return /^https:\/\/[a-z0-9-]+\.i\.posthog\.com$/.test(ingestHost)
    ? ingestHost.replace(".i.posthog.com", ".posthog.com")
    : ingestHost
}

async function runHogQL(query: string, name: string): Promise<unknown[][]> {
  const settings = config()
  if (!settings) throw new PostHogQueryError(503, "PostHog query credentials are not configured")

  const endpoint = `${posthogAppHost()}/api/projects/${encodeURIComponent(settings.projectId)}/query/`
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: { kind: "HogQLQuery", query },
        name,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(QUERY_TIMEOUT_MS),
    })
  } catch (error) {
    const name =
      error && typeof error === "object" && "name" in error
        ? String((error as { name?: unknown }).name)
        : ""
    if (name === "TimeoutError" || name === "AbortError") {
      throw new PostHogQueryError(504, "PostHog query timed out")
    }
    throw new PostHogQueryError(502, "PostHog could not be reached")
  }

  if (!response.ok) {
    // The upstream body may contain account detail, so it is never forwarded.
    throw new PostHogQueryError(response.status, `PostHog query failed with status ${response.status}`)
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new PostHogQueryError(502, "PostHog returned an unreadable response")
  }

  const results = (payload as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) {
    throw new PostHogQueryError(502, "PostHog returned no query results")
  }
  return results.filter((row): row is unknown[] => Array.isArray(row))
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

// `days` is always one of 7, 30 or 90 (see ANALYTICS_RANGE_DAYS), so
// interpolating the interval is safe and keeps the SQL readable to PostHog's
// query log. Calendar days are UTC, matching PostHog's toDate(now()).

function totalsQuery(days: number): string {
  const currentStart = days - 1
  const windowStart = 2 * days - 1
  // Visitors and sessions are scoped to page views: they describe traffic, so
  // a server-only event (a waitlist signup, a suggestion) never counts as a
  // reader and views per visitor stays a real ratio.
  return `SELECT
  if(timestamp >= toDate(now()) - INTERVAL ${currentStart} DAY, 'current', 'previous') AS period,
  uniq(if(event = '$pageview', distinct_id, NULL)) AS visitors,
  countIf(event = '$pageview') AS pageviews,
  uniq(if(event = '$pageview', properties.$session_id, NULL)) AS sessions
FROM events
WHERE timestamp >= toDate(now()) - INTERVAL ${windowStart} DAY
  AND timestamp < toDate(now()) + INTERVAL 1 DAY
GROUP BY period`
}

function dailyQuery(days: number): string {
  return `SELECT
  toString(toDate(timestamp)) AS day,
  uniq(if(event = '$pageview', distinct_id, NULL)) AS visitors,
  countIf(event = '$pageview') AS pageviews
FROM events
WHERE timestamp >= toDate(now()) - INTERVAL ${days - 1} DAY
  AND timestamp < toDate(now()) + INTERVAL 1 DAY
GROUP BY day
ORDER BY day`
}

function pagesQuery(days: number): string {
  return `SELECT
  properties.route AS route,
  properties.$pathname AS pathname,
  count() AS views
FROM events
WHERE event = '$pageview'
  AND timestamp >= toDate(now()) - INTERVAL ${days - 1} DAY
  AND timestamp < toDate(now()) + INTERVAL 1 DAY
GROUP BY route, pathname
ORDER BY views DESC
LIMIT 60`
}

function sourcesQuery(days: number): string {
  return `SELECT
  properties.$referring_domain AS domain,
  properties.$referrer AS referrer,
  count() AS visits
FROM events
WHERE event = '$pageview'
  AND timestamp >= toDate(now()) - INTERVAL ${days - 1} DAY
  AND timestamp < toDate(now()) + INTERVAL 1 DAY
GROUP BY domain, referrer
ORDER BY visits DESC
LIMIT 100`
}

function eventsQuery(days: number): string {
  return `SELECT event, count() AS total
FROM events
WHERE event NOT LIKE '$%'
  AND timestamp >= toDate(now()) - INTERVAL ${days - 1} DAY
  AND timestamp < toDate(now()) + INTERVAL 1 DAY
GROUP BY event
ORDER BY total DESC
LIMIT 12`
}

/* ------------------------------------------------------------------ */
/* Row normalisation                                                   */
/* ------------------------------------------------------------------ */

function toCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

function utcDays(days: number): string[] {
  const now = new Date()
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const result: string[] = []
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    result.push(new Date(today - offset * 86_400_000).toISOString().slice(0, 10))
  }
  return result
}

function buildSeries(days: number, rows: unknown[][]): AnalyticsPoint[] {
  const byDay = new Map<string, { visitors: number; pageviews: number }>()
  for (const row of rows) {
    const date = String(row[0] ?? "").slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    byDay.set(date, { visitors: toCount(row[1]), pageviews: toCount(row[2]) })
  }
  return utcDays(days).map((date) => ({
    date,
    visitors: byDay.get(date)?.visitors ?? 0,
    pageviews: byDay.get(date)?.pageviews ?? 0,
  }))
}

const ROUTE_LABELS: Record<string, string> = {
  "/": "Home",
  "/models/[id]": "Model pages",
  "/companies/[id]": "Laboratory pages",
  "/compare/[id]": "Comparisons",
  "/best/[id]": "Best by task",
  "/alternatives/[id]": "Alternatives",
  "/models": "Models",
  "/companies": "Laboratories",
  "/compare": "Compare",
  "/best": "Best by task",
  "/score": "ModelRegistry Score",
  "/irt": "IRT board",
  "/flagships": "Flagships",
  "/pricing": "Pricing",
  "/context": "Context windows",
  "/licenses": "Licenses",
  "/modalities": "Modalities",
  "/timeline": "Release timeline",
  "/insights": "Insights",
  "/insights/lab-claims-vs-independent": "Lab claims vs independent",
  "/insights/cost-of-intelligence": "Cost of intelligence",
  "/docs": "API and docs",
  "/cli": "CLI",
  "/open-source": "Open source",
  "/trust": "Trust",
  "/methodology": "Methodology",
  "/about": "About",
  "/privacy": "Privacy",
  "/terms": "Terms",
  "/changelog": "Changelog",
  "/suggest": "Suggest a model",
  "/alerts": "Model Alerts",
  "/contact": "Contact",
  "/analytics": "Analytics",
  "/retired": "Retired models",
  "/verify": "Verify snapshot",
  "/why": "Why ModelRegistry",
  "/editorial-policy": "Editorial policy",
  "/attributions": "Attributions",
}

function routePath(raw: unknown): string {
  if (typeof raw !== "string") return "/"
  let path = raw.trim()
  if (!path) return "/"
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname
    } catch {
      return "/"
    }
  }
  path = path.split(/[?#]/)[0] || "/"
  if (!path.startsWith("/")) path = `/${path}`
  return routeTemplate(path)
}

function routeLabel(route: string): string {
  const known = ROUTE_LABELS[route]
  if (known) return known
  const parts = route.replace(/^\/+/, "").split("/").filter(Boolean)
  if (parts.length === 0) return "Home"
  return parts
    .map((part) => {
      if (/^\[.+\]$/.test(part)) return "detail"
      const text = part.replace(/[-_]+/g, " ").trim()
      return text ? text.charAt(0).toUpperCase() + text.slice(1) : part
    })
    .join(" / ")
}

function buildPages(rows: unknown[][]): AnalyticsPageRow[] {
  const totals = new Map<string, number>()
  for (const row of rows) {
    const path = routePath(row[0] || row[1])
    totals.set(path, (totals.get(path) ?? 0) + toCount(row[2]))
  }
  return [...totals.entries()]
    .filter(([, views]) => views > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([route, views]) => ({
      route,
      label: routeLabel(route),
      views,
      ...(routeHref(route) ? { href: routeHref(route) } : {}),
    }))
}

// Collection pages that host a collapsed detail route. Linking there keeps a
// "Model pages" row useful while the count itself stays aggregated per template.
const TEMPLATE_HREFS: Record<string, string> = {
  "/models/[id]": "/models",
  "/companies/[id]": "/companies",
  "/compare/[id]": "/compare",
  "/best/[id]": "/best",
  "/alternatives/[id]": "/alternatives",
}

function routeHref(route: string): string | undefined {
  if (TEMPLATE_HREFS[route]) return TEMPLATE_HREFS[route]
  if (route.includes("[")) return undefined
  return ROUTE_LABELS[route] ? route : undefined
}

const SELF_REFERRERS = new Set([
  "modelregistry.tirup.in",
  "modelregistry.vercel.app",
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
])

const SOURCE_NAMES: Record<string, string> = {
  "google.com": "Google",
  "google.in": "Google",
  "google.co.in": "Google",
  "google.co.uk": "Google",
  "bing.com": "Bing",
  "bing.in": "Bing",
  "instagram.com": "Instagram",
  "l.instagram.com": "Instagram",
  "x.com": "X",
  "twitter.com": "X",
  "t.co": "X",
  "github.com": "GitHub",
  "news.ycombinator.com": "Hacker News",
  "linkedin.com": "LinkedIn",
  "lnkd.in": "LinkedIn",
  "reddit.com": "Reddit",
  "peerlist.io": "Peerlist",
  "chatgpt.com": "ChatGPT",
  "openai.com": "ChatGPT",
  "perplexity.ai": "Perplexity",
  "duckduckgo.com": "DuckDuckGo",
  "search.brave.com": "Brave Search",
  "producthunt.com": "Product Hunt",
}

function sourceName(domainRaw: unknown, referrerRaw: unknown): string | null {
  let host = typeof domainRaw === "string" ? domainRaw.trim().toLowerCase() : ""
  const referrer = typeof referrerRaw === "string" ? referrerRaw.trim() : ""

  if (!host || host === "$direct" || host === "direct") {
    if (!referrer) return "Direct"
    try {
      host = new URL(referrer).hostname.toLowerCase()
    } catch {
      return "Direct"
    }
  }
  if (host.includes("://")) {
    try {
      host = new URL(host).hostname.toLowerCase()
    } catch {
      return "Direct"
    }
  }

  host = host.replace(/^www\./, "").replace(/\.$/, "")
  if (!host) return "Direct"
  if (SELF_REFERRERS.has(host)) return null
  return SOURCE_NAMES[host] ?? host
}

function buildSources(rows: unknown[][]): AnalyticsSourceRow[] {
  const totals = new Map<string, number>()
  for (const row of rows) {
    const name = sourceName(row[0], row[1])
    if (!name) continue
    totals.set(name, (totals.get(name) ?? 0) + toCount(row[2]))
  }
  return [...totals.entries()]
    .filter(([, views]) => views > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([name, views]) => ({ name, views }))
}

const EVENT_LABELS: Record<string, string> = {
  model_viewed: "Model views",
  compare_viewed: "Comparisons",
  best_viewed: "Best by task views",
  content_copied: "Prompts copied",
  share_card_downloaded: "Share cards saved",
  waitlist_signup: "Waitlist signups",
  model_suggestion_prepared: "Model suggestions",
}

function buildEvents(rows: unknown[][]): AnalyticsEventRow[] {
  // Only the registry's documented product events are published. Anything
  // else in the project (PostHog's own bookkeeping, old tooling, tests) stays
  // off the page, including its event name.
  const totals = new Map<string, number>()
  for (const row of rows) {
    const event = String(row[0] ?? "")
    if (!(event in EVENT_LABELS)) continue
    const count = toCount(row[1])
    if (count > 0) totals.set(event, count)
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([event, count]) => ({ event, count, label: EVENT_LABELS[event] }))
}

function pickTotals(rows: unknown[][]): AnalyticsPayload["totals"] {
  const empty = { value: 0, previous: 0 }
  const totals = { visitors: { ...empty }, pageviews: { ...empty }, sessions: { ...empty } }
  for (const row of rows) {
    const period = String(row[0] ?? "")
    const target = period === "current" ? "value" : period === "previous" ? "previous" : null
    if (!target) continue
    totals.visitors[target] = toCount(row[1])
    totals.pageviews[target] = toCount(row[2])
    totals.sessions[target] = toCount(row[3])
  }
  return totals
}

/* ------------------------------------------------------------------ */
/* Public reader                                                       */
/* ------------------------------------------------------------------ */

interface CachedPayload {
  expires: number
  payload: AnalyticsPayload
}

/**
 * Small per-instance cache. The CDN cache in front of /api/analytics answers
 * almost every request; this only stops concurrent misses inside one Worker
 * isolate from running the same five queries twice.
 */
const memoryCache = new Map<AnalyticsRange, CachedPayload>()
const inflight = new Map<AnalyticsRange, Promise<AnalyticsPayload>>()

async function loadPostHogAnalytics(range: AnalyticsRange): Promise<AnalyticsPayload> {
  const days = ANALYTICS_RANGE_DAYS[range]

  // Two waves keep concurrent queries at or below PostHog's limit of three.
  const [totalRows, dailyRows, pageRows] = await Promise.all([
    runHogQL(totalsQuery(days), "modelregistry_analytics_totals"),
    runHogQL(dailyQuery(days), "modelregistry_analytics_daily"),
    runHogQL(pagesQuery(days), "modelregistry_analytics_pages"),
  ])
  const [sourceRows, eventRows] = await Promise.all([
    runHogQL(sourcesQuery(days), "modelregistry_analytics_sources"),
    runHogQL(eventsQuery(days), "modelregistry_analytics_events"),
  ])

  return {
    ok: true,
    range,
    days,
    generatedAt: new Date().toISOString(),
    cacheSeconds: ANALYTICS_CACHE_SECONDS,
    totals: pickTotals(totalRows),
    series: buildSeries(days, dailyRows),
    pages: buildPages(pageRows),
    sources: buildSources(sourceRows),
    events: buildEvents(eventRows),
  }
}

export async function fetchPostHogAnalytics(range: AnalyticsRange): Promise<AnalyticsPayload> {
  const cached = memoryCache.get(range)
  if (cached && cached.expires > Date.now()) return cached.payload

  const pending = inflight.get(range)
  if (pending) return pending

  const request = loadPostHogAnalytics(range)
    .then((payload) => {
      memoryCache.set(range, {
        expires: Date.now() + ANALYTICS_CACHE_SECONDS * 1000,
        payload,
      })
      return payload
    })
    .finally(() => {
      inflight.delete(range)
    })

  inflight.set(range, request)
  return request
}
