/**
 * Number, count and date formatting for the analytics surfaces. Kept in a
 * pure module so the server, the chart and the dashboard all print the same
 * strings for the same value.
 */

const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })
const compactNumber = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
})

const shortDay = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
})

const longDay = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
})

const yearDay = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
})

const utcClock = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
})

function safeCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
}

function parseUtcDate(isoDate: string): Date | null {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Exact aggregate, with grouping separators: 12480 becomes 12,480. */
export function formatCount(value: number): string {
  return wholeNumber.format(safeCount(value))
}

/** Axis and tight-space figure: 12480 becomes 12.5K, 420 stays 420. */
export function formatCompact(value: number): string {
  const count = safeCount(value)
  if (count < 1000) return wholeNumber.format(count)
  return compactNumber.format(count)
}

/** A UTC calendar day ("2026-12-21") as "Dec 21" or "Mon, Dec 21, 2026". */
export function formatDay(isoDate: string, style: "short" | "long" = "short"): string {
  const date = parseUtcDate(isoDate)
  if (!date) return isoDate
  return style === "short" ? shortDay.format(date) : longDay.format(date)
}

/** "2026-11-22" to "2026-12-21" as "Nov 22 to Dec 21, 2026" (or both years if needed). */
export function formatDayRange(startIso: string, endIso: string): string {
  const start = parseUtcDate(startIso)
  const end = parseUtcDate(endIso)
  if (!start || !end) return `${startIso} to ${endIso}`
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear()
  return `${sameYear ? shortDay.format(start) : yearDay.format(start)} to ${yearDay.format(end)}`
}

/** An ISO instant as a UTC clock time: "08:42 UTC". */
export function formatUtcTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return `${utcClock.format(date)} UTC`
}
