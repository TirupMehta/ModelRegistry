"use client"

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react"
import Link from "next/link"
import {
  LineChart,
  Minus,
  RadioTower,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react"
import CountUp from "@/components/analytics/count-up"
import RangeSwitcher from "@/components/analytics/range-switcher"
import TrafficChart from "@/components/analytics/traffic-chart"
import {
  ANALYTICS_RANGE_DAYS,
  DEFAULT_ANALYTICS_RANGE,
  type AnalyticsErrorCode,
  type AnalyticsEventRow,
  type AnalyticsPageRow,
  type AnalyticsPayload,
  type AnalyticsPoint,
  type AnalyticsRange,
  type AnalyticsSourceRow,
} from "@/lib/analytics-types"
import { formatCount, formatDay, formatDayRange, formatUtcTime } from "@/lib/analytics-format"
import { cn } from "@/lib/utils"

/**
 * /analytics.
 *
 * One main-theme card panel carries the headline figures and the chart; the
 * detail below is a quiet, rule-led ledger on paper rather than another row of
 * cards. Figures arrive from /api/analytics, which is CDN-cached for five
 * minutes; responses are kept per range in memory so switching back to a
 * visited range is instant while the fresh copy revalidates.
 */

const ERROR_CODES = new Set<AnalyticsErrorCode>([
  "invalid_range",
  "not_configured",
  "rate_limited",
  "timeout",
  "upstream_unavailable",
])

function isAnalyticsError(value: unknown): value is AnalyticsErrorCode {
  return typeof value === "string" && ERROR_CODES.has(value as AnalyticsErrorCode)
}

interface Metric {
  label: string
  value: number
  previous: number
  kind: "count" | "ratio"
}

function formatMetric(kind: Metric["kind"], value: number): string {
  if (kind === "ratio") return value > 0 ? value.toFixed(2) : "0.00"
  return formatCount(Math.round(value))
}

export default function AnalyticsDashboard() {
  const [range, setRange] = useState<AnalyticsRange>(DEFAULT_ANALYTICS_RANGE)
  const [cache, setCache] = useState<Partial<Record<AnalyticsRange, AnalyticsPayload>>>({})
  const [error, setError] = useState<AnalyticsErrorCode | null>(null)
  const [loading, setLoading] = useState(true)
  const [reloadToken, setReloadToken] = useState(0)
  const cacheRef = useRef<Partial<Record<AnalyticsRange, AnalyticsPayload>>>({})
  cacheRef.current = cache

  const current = cache[range]
  const days = ANALYTICS_RANGE_DAYS[range]
  const refreshing = loading && Boolean(current)
  const initialLoading = loading && !current

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    setLoading(true)
    setError(null)

    fetch(`/api/analytics?range=${range}`, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    })
      .then(async (response) => {
        let body: unknown = null
        try {
          body = await response.json()
        } catch {
          body = null
        }
        if (!active) return

        const record = body && typeof body === "object" ? (body as Record<string, unknown>) : null
        if (response.ok && record?.ok === true) {
          const payload = body as AnalyticsPayload
          setCache((previous) => ({ ...previous, [range]: payload }))
          return
        }

        if (isAnalyticsError(record?.error)) {
          setError(record?.error)
        } else if (response.status === 429) {
          setError("rate_limited")
        } else if (response.status === 504) {
          setError("timeout")
        } else if (response.status === 503) {
          setError("not_configured")
        } else {
          setError("upstream_unavailable")
        }
      })
      .catch((reason: unknown) => {
        if (!active) return
        if (reason instanceof DOMException && reason.name === "AbortError") return
        setError("upstream_unavailable")
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [range, reloadToken])

  // A dashboard left open in a background tab catches up when the visitor
  // returns, once the cached copy is older than its stated cache window.
  useEffect(() => {
    const refreshIfStale = () => {
      if (document.visibilityState !== "visible") return
      const payload = cacheRef.current[range]
      if (!payload) return
      const age = Date.now() - Date.parse(payload.generatedAt)
      if (Number.isFinite(age) && age > payload.cacheSeconds * 1000) {
        setReloadToken((value) => value + 1)
      }
    }
    document.addEventListener("visibilitychange", refreshIfStale)
    return () => document.removeEventListener("visibilitychange", refreshIfStale)
  }, [range])

  const metrics = useMemo<Metric[] | null>(() => {
    if (!current) return null
    const { totals } = current
    return [
      {
        label: "Visitors",
        value: totals.visitors.value,
        previous: totals.visitors.previous,
        kind: "count",
      },
      {
        label: "Page views",
        value: totals.pageviews.value,
        previous: totals.pageviews.previous,
        kind: "count",
      },
      {
        label: "Sessions",
        value: totals.sessions.value,
        previous: totals.sessions.previous,
        kind: "count",
      },
      {
        label: "Views per visitor",
        value: totals.visitors.value > 0 ? totals.pageviews.value / totals.visitors.value : 0,
        previous:
          totals.visitors.previous > 0
            ? totals.pageviews.previous / totals.visitors.previous
            : 0,
        kind: "ratio",
      },
    ]
  }, [current])

  const insight = useMemo(() => {
    if (!current) return null
    const series = current.series
    let peak: AnalyticsPoint | null = null
    let totalViews = 0
    for (const point of series) {
      totalViews += point.pageviews
      if (!peak || point.pageviews > peak.pageviews) peak = point
    }
    if (!peak || totalViews === 0) return null
    return { peak, average: totalViews / Math.max(1, series.length) }
  }, [current])

  const firstDate = current?.series[0]?.date
  const lastDate = current?.series.length
    ? current.series[current.series.length - 1].date
    : undefined
  const windowLabel =
    firstDate && lastDate
      ? `${formatDayRange(firstDate, lastDate)} · UTC`
      : `Last ${days} days · UTC`
  const updatedLabel = current ? formatUtcTime(current.generatedAt) : ""

  const retry = () => setReloadToken((value) => value + 1)
  const replayKey = current ? `${range}-${current.generatedAt}` : range
  const primary = metrics?.[0]
  const supporting = metrics?.slice(1) ?? []

  return (
    <section className="page pt-2 sm:pt-2.5">
      <h1 className="sr-only">Site analytics</h1>
      <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-small text-fg-muted sm:mb-5">
        <span>{windowLabel}</span>
        <span className="h-3 w-px bg-black/10 dark:bg-white/15" aria-hidden="true" />
        {current ? (
          <span>
            Updated <time dateTime={current.generatedAt}>{updatedLabel}</time>
          </span>
        ) : (
          <span>Refreshes every 30 minutes</span>
        )}
        {current ? (
          <>
            <span
              className="hidden h-3 w-px bg-black/10 dark:bg-white/15 sm:inline-block"
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refreshes every 30 minutes</span>
          </>
        ) : null}
      </p>

      <div role="status" aria-live="polite" className="sr-only">
        {initialLoading
          ? "Loading analytics"
          : refreshing
            ? `Updating for the last ${days} days`
            : ""}
      </div>

      {current && error ? (
        <div
          role="status"
          className="tile mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 text-small text-fg-muted"
        >
          <RefreshCw size={12} aria-hidden="true" className="shrink-0" />
          <span>Could not refresh from PostHog. Showing the last loaded figures.</span>
          <button
            type="button"
            onClick={retry}
            className="cursor-pointer font-medium text-accent-ink underline-offset-2 hover:underline"
          >
            Try again
          </button>
        </div>
      ) : null}

      {/* Main-theme card panel: range control, headline figures, chart. */}
      <section
        aria-labelledby="analytics-traffic-title"
        className="analytics-panel analytics-enter rounded-2xl p-5 sm:p-7 lg:p-8"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="font-mono text-caption uppercase tracking-wide text-[color:var(--panel-muted)]">
              Latest readout
            </p>
            <h2
              id="analytics-traffic-title"
              className="mt-1.5 font-display text-heading font-semibold tracking-tight text-[color:var(--panel-fg)]"
            >
              Traffic over time
            </h2>
            <p className="mt-1 text-small leading-5 text-[color:var(--panel-muted)]">
              Page views and unique visitors by UTC day.
            </p>
          </div>
          <div className="w-full shrink-0 sm:w-auto">
            <RangeSwitcher value={range} onChange={setRange} />
          </div>
        </div>

        {current && metrics && primary ? (
          <div
            className={cn(
              "transition-opacity duration-300 ease-settle",
              refreshing && "pointer-events-none opacity-55"
            )}
            aria-busy={refreshing}
          >
            <div className="mt-7 grid gap-y-7 border-t border-[color:var(--panel-rule)] pt-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.75fr)] lg:items-end lg:gap-x-10">
              <div className="min-w-0">
                <p className="text-caption font-medium uppercase tracking-wide text-[color:var(--panel-muted)]">
                  {primary.label}
                </p>
                <p className="mt-2.5 font-display text-display font-semibold leading-none tracking-tight tabular-nums text-[color:var(--panel-fg)]">
                  <CountUp value={primary.value} format={(value) => formatMetric(primary.kind, value)} />
                </p>
                {primary.previous > 0 ? (
                  <p className="mt-3.5 flex flex-wrap items-center gap-x-1.5 text-caption text-[color:var(--panel-muted)]">
                    <Delta value={primary.value} previous={primary.previous} tone="ink" />
                    <span>vs prior {days} days</span>
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-3 gap-x-3 sm:gap-x-0">
                {supporting.map((metric, index) => (
                  <div
                    key={metric.label}
                    className={cn(
                      "min-w-0",
                      index > 0 &&
                        "border-l border-[color:var(--panel-rule)] pl-3 sm:pl-5 lg:pl-5"
                    )}
                  >
                    <p className="min-h-8 text-caption font-medium uppercase leading-4 tracking-wide text-[color:var(--panel-muted)]">
                      {metric.label}
                    </p>
                    <p className="mt-2 font-display text-heading font-semibold leading-none tracking-tight tabular-nums text-[color:var(--panel-fg)] lg:text-page">
                      <CountUp
                        value={metric.value}
                        format={(value) => formatMetric(metric.kind, value)}
                      />
                    </p>
                    {metric.previous > 0 ? (
                      <p className="mt-3 text-caption text-[color:var(--panel-muted)]">
                        <Delta value={metric.value} previous={metric.previous} tone="ink" />
                        <span className="sr-only"> vs prior {days} days</span>
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-8 border-t border-[color:var(--panel-rule)] pt-6">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <div className="flex items-center gap-5 font-mono text-caption uppercase tracking-wide text-[color:var(--panel-muted)]">
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-block h-[2px] w-4 rounded-full"
                      style={{ backgroundColor: "rgb(var(--panel-accent-rgb))" }}
                    />
                    Page views
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-block h-[2px] w-4 rounded-full"
                      style={{ backgroundColor: "var(--panel-fg)" }}
                    />
                    Visitors
                  </span>
                </div>
              </div>

              <TrafficChart key={replayKey} series={current.series} />

              {insight ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-[color:var(--panel-rule)] pt-4 text-small text-[color:var(--panel-muted)]">
                  <span>
                    Busiest day{" "}
                    <span className="font-medium text-[color:var(--panel-fg)]">
                      {formatDay(insight.peak.date)}
                    </span>{" "}
                    with{" "}
                    <span className="font-medium tabular-nums text-[color:var(--panel-fg)]">
                      {formatCount(insight.peak.pageviews)}
                    </span>{" "}
                    page views
                  </span>
                  <span>
                    Daily average{" "}
                    <span className="font-medium tabular-nums text-[color:var(--panel-fg)]">
                      {formatCount(insight.average)}
                    </span>{" "}
                    page views
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        ) : error ? (
          <AnalyticsErrorPanel code={error} onRetry={retry} />
        ) : (
          <PanelSkeleton />
        )}
      </section>

      {current && metrics ? (
        <div
          className={cn(
            "analytics-enter transition-opacity duration-300 ease-settle",
            refreshing && "pointer-events-none opacity-55"
          )}
        >
          <DetailLedger current={current} replayKey={replayKey} />
        </div>
      ) : initialLoading ? (
        <LedgerSkeleton />
      ) : null}

      <section aria-labelledby="analytics-method-title" className="rule-t mt-14 pt-6 sm:mt-20 sm:pt-7">
        <div className="grid gap-5 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)] sm:gap-x-10">
          <div>
            <p className="font-mono text-caption uppercase tracking-wide text-fg-muted">Method</p>
            <h2
              id="analytics-method-title"
              className="mt-2 font-display text-title font-semibold tracking-tight text-fg-strong"
            >
              How these numbers are counted
            </h2>
          </div>
          <div>
            <p className="max-w-[62ch] text-small leading-6 text-fg-muted">
              Figures are read from PostHog on the server and cached for thirty minutes, so a new
              visit can take a moment to show up. Visitors and sessions count page views only,
              days follow UTC, and analytics runs without cookies, session recording, autocapture
              or profiles.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-small">
              <Link
                href="/privacy#your-analytics-choice"
                className="font-medium text-accent-ink underline-offset-4 hover:underline"
              >
                Privacy and your choice
              </Link>
              <Link
                href="/methodology"
                className="text-fg-muted transition-colors duration-150 hover:text-accent-ink"
              >
                How the registry is made
              </Link>
            </div>
          </div>
        </div>
      </section>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Delta indicator                                                      */
/* ------------------------------------------------------------------ */

function Delta({
  value,
  previous,
  tone = "paper",
}: {
  value: number
  previous: number
  tone?: "paper" | "ink"
}) {
  const positiveClass = tone === "ink" ? "text-[color:var(--panel-good)]" : "text-good"
  const neutralClass = tone === "ink" ? "text-[color:var(--panel-muted)]" : ""

  // No prior period (the reader's history starts inside this window): there
  // is nothing to compare against, so render no delta at all. Stamping every
  // metric "New", including the ratio, reads as a glitch.
  if (previous <= 0) return null

  const percent = ((value - previous) / previous) * 100
  if (!Number.isFinite(percent) || Math.abs(percent) < 0.05) {
    return (
      <span className={cn("inline-flex items-center gap-0.5 font-medium tabular-nums", neutralClass)}>
        <Minus size={12} aria-hidden="true" />
        0.0%
      </span>
    )
  }

  const up = percent > 0
  // A single stray visitor in the prior window would otherwise print a
  // six-digit growth figure that means nothing and breaks the tile.
  const capped = Math.abs(percent) >= 999.5
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 font-medium tabular-nums",
        up ? positiveClass : neutralClass
      )}
    >
      {up ? (
        <TrendingUp size={12} aria-hidden="true" />
      ) : (
        <TrendingDown size={12} aria-hidden="true" />
      )}
      {capped ? ">999%" : `${up ? "+" : "−"}${Math.abs(percent).toFixed(1)}%`}
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Detail ledger                                                        */
/* ------------------------------------------------------------------ */

function barStyle(fraction: number, index: number): CSSProperties {
  return {
    "--bar-scale": Math.max(0.035, Math.min(1, fraction)),
    animationDelay: `${index * 45}ms`,
  } as CSSProperties
}

function EmptyList({ children }: { children: ReactNode }) {
  return <p className="py-6 text-small leading-5 text-fg-muted">{children}</p>
}

function DetailLedger({ current, replayKey }: { current: AnalyticsPayload; replayKey: string }) {
  return (
    <section aria-label="Traffic detail" className="mt-12 sm:mt-16">
      <div className="rule-t flex items-end justify-between gap-4 pt-5 sm:pt-6">
        <h2 className="font-display text-heading font-semibold tracking-tight text-fg-strong">
          Traffic detail
        </h2>
        <span className="font-mono text-caption uppercase tracking-wide text-fg-muted">
          Last {current.days} days
        </span>
      </div>
      <div className="mt-8 grid gap-x-10 gap-y-12 md:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] md:gap-x-12">
        <PagesPanel rows={current.pages} replayKey={replayKey} />
        <div className="flex min-w-0 flex-col gap-10">
          <SourcesPanel rows={current.sources} replayKey={replayKey} />
          <EventsPanel rows={current.events} />
        </div>
      </div>
    </section>
  )
}

function PagesPanel({ rows, replayKey }: { rows: AnalyticsPageRow[]; replayKey: string }) {
  const max = Math.max(1, ...rows.map((row) => row.views))
  return (
    <section aria-labelledby="analytics-pages-title" className="min-w-0">
      <div className="flex items-baseline justify-between gap-4">
        <h3
          id="analytics-pages-title"
          className="font-display text-title font-semibold tracking-tight text-fg-strong"
        >
          Most viewed pages
        </h3>
        <span className="font-mono text-caption uppercase tracking-wide text-fg-muted">Views</span>
      </div>
      <p className="mt-1.5 min-h-10 text-small leading-5 text-fg-muted">
        Page views by route. Detail pages are grouped by template.
      </p>
      <div className="mt-4 rule-t">
        {rows.length === 0 ? (
          <EmptyList>No page views were recorded in this window.</EmptyList>
        ) : (
          <ul key={replayKey} className="[&>li]:rule-b">
            {rows.map((row, index) => (
              <li key={row.route}>
                {row.href ? (
                  <Link
                    href={row.href}
                    className="group -mx-2 flex items-start gap-3 rounded-lg px-2 py-4 transition-colors duration-200 ease-settle hover:bg-[var(--tile)]"
                  >
                    <PageRowContent row={row} index={index} max={max} interactive />
                  </Link>
                ) : (
                  <div className="-mx-2 flex items-start gap-3 px-2 py-4">
                    <PageRowContent row={row} index={index} max={max} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function PageRowContent({
  row,
  max,
  index = 0,
  interactive = false,
}: {
  row: AnalyticsPageRow
  max: number
  index?: number
  interactive?: boolean
}) {
  return (
    <>
      <span className="mt-1 w-5 shrink-0 font-mono text-caption tabular-nums text-fg-muted">
        {String(index + 1).padStart(2, "0")}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-4">
          <span
            title={row.label}
            className={cn(
              "truncate font-display text-title font-medium tracking-tight text-fg-strong transition-colors duration-200 ease-settle",
              interactive && "group-hover:text-accent-ink"
            )}
          >
            {row.label}
          </span>
          <span className="shrink-0 font-display text-title font-semibold tabular-nums tracking-tight text-fg-strong">
            {formatCount(row.views)}
          </span>
        </span>
        <span
          title={row.route}
          className="mt-0.5 block truncate font-mono text-caption text-fg-muted"
        >
          {row.route}
        </span>
        <span className="mt-3 block h-[2px] overflow-hidden rounded-full bg-[var(--rule)]">
          <span
            className="analytics-bar block h-full rounded-full bg-accent"
            style={barStyle(row.views / max, index)}
          />
        </span>
      </span>
    </>
  )
}

function SourcesPanel({ rows, replayKey }: { rows: AnalyticsSourceRow[]; replayKey: string }) {
  const max = Math.max(1, ...rows.map((row) => row.views))
  return (
    <section aria-labelledby="analytics-sources-title" className="min-w-0">
      <div className="flex items-baseline justify-between gap-4">
        <h3
          id="analytics-sources-title"
          className="font-display text-title font-semibold tracking-tight text-fg-strong"
        >
          Referrers
        </h3>
        <span className="font-mono text-caption uppercase tracking-wide text-fg-muted">Views</span>
      </div>
      <p className="mt-1.5 min-h-10 text-small leading-5 text-fg-muted">
        External sites and direct visits.
      </p>
      <div className="mt-4 rule-t">
        {rows.length === 0 ? (
          <EmptyList>No referrers were recorded in this window.</EmptyList>
        ) : (
          <ul key={replayKey} className="[&>li]:rule-b">
            {rows.map((row, index) => (
              <li key={row.name} className="py-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 w-4 shrink-0 font-mono text-caption tabular-nums text-fg-muted">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-4">
                      <span
                        title={row.name}
                        className="truncate text-body font-medium text-fg-strong"
                      >
                        {row.name}
                      </span>
                      <span className="shrink-0 font-display text-body font-semibold tabular-nums text-fg-strong">
                        {formatCount(row.views)}
                      </span>
                    </span>
                    <span className="mt-2 block h-[2px] overflow-hidden rounded-full bg-[var(--rule)]">
                      <span
                        className="analytics-bar block h-full rounded-full bg-[var(--fg)] opacity-30"
                        style={barStyle(row.views / max, index)}
                      />
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function EventsPanel({ rows }: { rows: AnalyticsEventRow[] }) {
  return (
    <section aria-labelledby="analytics-events-title" className="min-w-0">
      <div className="flex items-baseline justify-between gap-4">
        <h3
          id="analytics-events-title"
          className="font-display text-title font-semibold tracking-tight text-fg-strong"
        >
          Product events
        </h3>
        <span className="font-mono text-caption uppercase tracking-wide text-fg-muted">Count</span>
      </div>
      <p className="mt-1.5 min-h-10 text-small leading-5 text-fg-muted">
        Explicit actions beyond page views.
      </p>
      <div className="mt-4 rule-t">
        {rows.length === 0 ? (
          <EmptyList>No product events were recorded in this window.</EmptyList>
        ) : (
          <ul className="[&>li]:rule-b">
            {rows.map((row) => (
              <li key={row.event} className="flex items-baseline justify-between gap-4 py-3">
                <span className="min-w-0 text-body font-medium text-fg-strong">{row.label}</span>
                <span className="shrink-0 font-display text-body font-semibold tabular-nums text-fg-strong">
                  {formatCount(row.count)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Error and loading states                                             */
/* ------------------------------------------------------------------ */

const ERROR_COPY: Record<
  AnalyticsErrorCode,
  { title: string; body: string; retry: boolean; icon: LucideIcon }
> = {
  not_configured: {
    title: "The analytics reader is offline",
    body: "This deployment is not connected to PostHog yet, so there are no figures to show here. Nothing else on the registry is affected.",
    retry: false,
    icon: RadioTower,
  },
  upstream_unavailable: {
    title: "Traffic could not be loaded",
    body: "PostHog could not be reached just now. Nothing else on the registry is affected.",
    retry: true,
    icon: LineChart,
  },
  timeout: {
    title: "PostHog took too long to answer",
    body: "The analytics request timed out before it returned. Try again in a moment.",
    retry: true,
    icon: LineChart,
  },
  rate_limited: {
    title: "PostHog asked us to slow down",
    body: "The analytics reader reached its query limit. Figures will return in a few minutes, or you can try again now.",
    retry: true,
    icon: RadioTower,
  },
  invalid_range: {
    title: "Traffic could not be loaded",
    body: "That time range is not one this page can read. Choose another range above.",
    retry: false,
    icon: LineChart,
  },
}

function AnalyticsErrorPanel({
  code,
  onRetry,
}: {
  code: AnalyticsErrorCode
  onRetry: () => void
}) {
  const copy = ERROR_COPY[code]
  const Icon = copy.icon
  return (
    <div
      role="alert"
      className="mt-7 border-t border-[color:var(--panel-rule)] px-2 pb-8 pt-12 text-center sm:pb-14 sm:pt-16"
    >
      <div className="mx-auto flex max-w-md flex-col items-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[color:var(--panel-rule-strong)] bg-[var(--tile)] text-[color:var(--panel-muted)]">
          <Icon size={18} aria-hidden="true" />
        </span>
        <h2 className="mt-4 font-display text-heading font-semibold tracking-tight text-[color:var(--panel-fg)]">
          {copy.title}
        </h2>
        <p className="mt-2 text-body leading-6 text-[color:var(--panel-muted)]">{copy.body}</p>
        {copy.retry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[color:var(--panel-fg)] px-3.5 py-2 text-small font-semibold text-[color:var(--panel-bg)] shadow-sm transition-[background-color,color,transform] duration-200 ease-settle hover:bg-[rgb(var(--panel-accent-rgb))] hover:text-white active:scale-[0.97]"
          >
            <RefreshCw size={13} aria-hidden="true" />
            Try again
          </button>
        ) : (
          <Link
            href="/privacy#your-analytics-choice"
            className="mt-6 text-small font-medium text-[rgb(var(--panel-accent-rgb))] underline-offset-4 hover:underline"
          >
            How analytics works
          </Link>
        )}
      </div>
    </div>
  )
}

function PanelBlock({ className }: { className?: string }) {
  return (
    <span
      className={cn("block rounded-md bg-[var(--rule)]", className)}
    />
  )
}

function PanelSkeleton() {
  return (
    <div
      className="analytics-skeleton mt-7 border-t border-[color:var(--panel-rule)] pt-7"
      aria-hidden="true"
    >
      <div className="grid gap-y-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.75fr)] lg:items-end lg:gap-x-10">
        <div className="min-w-0">
          <PanelBlock className="h-4 w-16 rounded-full" />
          <div className="mt-2.5 h-10 sm:h-14 lg:h-[57px]">
            <PanelBlock className="h-full w-40" />
          </div>
          <div className="mt-3.5 flex">
            <PanelBlock className="h-4 w-28 rounded-full" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-x-3 sm:gap-x-0">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className={cn(
                "min-w-0",
                index > 0 && "border-l border-[color:var(--panel-rule)] pl-3 sm:pl-5 lg:pl-5"
              )}
            >
              <div className="min-h-8">
                <PanelBlock className="h-4 w-16 rounded-full" />
              </div>
              <div className="mt-2">
                <PanelBlock className="h-6 w-20 lg:h-9" />
              </div>
              <div className="mt-3">
                <PanelBlock className="h-4 w-12 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-8 border-t border-[color:var(--panel-rule)] pt-6">
        <div className="flex items-center justify-between">
          <PanelBlock className="h-4 w-40 rounded-full" />
          <PanelBlock className="h-4 w-16 rounded-full" />
        </div>
        <div className="mt-4 h-[232px] rounded-lg bg-[var(--surface-inset)] sm:h-[300px]" />
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 border-t border-[color:var(--panel-rule)] pt-4">
          <PanelBlock className="h-4 w-48 rounded-full" />
          <PanelBlock className="h-4 w-36 rounded-full" />
        </div>
      </div>
    </div>
  )
}

function SkeletonBlock({ className }: { className?: string }) {
  return <span className={cn("block rounded-md bg-[var(--rule)]", className)} />
}

function LedgerSkeleton() {
  return (
    <div className="analytics-skeleton mt-12 sm:mt-16" aria-hidden="true">
      <div className="rule-t flex items-end justify-between gap-4 pt-5 sm:pt-6">
        <SkeletonBlock className="h-7 w-36" />
        <SkeletonBlock className="h-4 w-24 rounded-full" />
      </div>
      <div className="mt-8 grid gap-x-10 gap-y-12 md:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] md:gap-x-12">
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-4">
            <SkeletonBlock className="h-6 w-40" />
            <SkeletonBlock className="h-4 w-14 rounded-full" />
          </div>
          <SkeletonBlock className="mt-1.5 h-4 w-52 rounded-full" />
          <SkeletonBlock className="mt-1.5 h-4 w-40 rounded-full" />
          <div className="mt-4 rule-t">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div key={index} className="rule-b flex items-start gap-3 py-4">
                <SkeletonBlock className="mt-1 h-3 w-4 rounded-full" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-4">
                    <SkeletonBlock className="h-6 w-36 rounded-full" />
                    <SkeletonBlock className="h-6 w-10 rounded-full" />
                  </div>
                  <SkeletonBlock className="mt-0.5 h-4 w-24 rounded-full" />
                  <SkeletonBlock className="mt-3 h-0.5 w-full rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-10">
          {[0, 1].map((section) => (
            <div key={section} className="min-w-0">
              <div className="flex items-baseline justify-between gap-4">
                <SkeletonBlock className="h-6 w-28" />
                <SkeletonBlock className="h-4 w-12 rounded-full" />
              </div>
              <SkeletonBlock className="mt-1.5 h-4 w-44 rounded-full" />
              <SkeletonBlock className="mt-1.5 h-4 w-32 rounded-full" />
              <div className="mt-4 rule-t">
                {(section === 0 ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]).map((row) => (
                  <div key={row} className="rule-b flex items-center gap-2.5 py-3">
                    <SkeletonBlock className="h-3 w-4 rounded-full" />
                    <SkeletonBlock className="h-6 w-28 flex-1 rounded-full" />
                    <SkeletonBlock className="h-6 w-10 rounded-full" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
