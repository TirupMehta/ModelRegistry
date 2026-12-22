import type { ModelItem } from "@/data/models"

/**
 * Scheduled price changes.
 *
 * A laboratory that publishes a promotional rate with an end date has told the
 * reader when the price will move. The registry stores that date on the pricing
 * citation (`promoEndsAt`) and test-price-windows keeps expired windows out of
 * it; this helper is the one place a page turns the stored date into a label,
 * so the model page and the pricing page can never disagree about which rate
 * is temporary or when it ends.
 */

export interface PromoWindow {
  /** YYYY-MM-DD the laboratory says the current rate ends. */
  endsAt: string
  /** Whole days from `today` to `endsAt`; 0 means the rate ends today. */
  daysLeft: number
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

function utcDay(value: string): number | null {
  if (!ISO_DATE.test(value)) return null
  const time = Date.parse(`${value}T00:00:00Z`)
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) return null
  return time
}

/**
 * The next promotional window still open on `today`, or null. Only pricing
 * citations are read: a `promoEndsAt` on an announcement is not a price
 * schedule. Past windows are ignored rather than published as current.
 */
export function activePromo(
  model: Pick<ModelItem, "fieldSources" | "sources">,
  today: string,
): PromoWindow | null {
  const todayMs = utcDay(today)
  if (todayMs === null) return null

  const pricing = [
    ...(model.fieldSources?.pricing ?? []),
    ...(model.sources ?? []).filter((source) => source.sourceType === "pricing"),
  ]

  let next: PromoWindow | null = null
  for (const source of pricing) {
    const endsAt = source?.promoEndsAt
    if (!endsAt) continue
    const endMs = utcDay(endsAt)
    if (endMs === null || endMs < todayMs) continue
    const daysLeft = Math.round((endMs - todayMs) / DAY_MS)
    if (!next || endsAt < next.endsAt) next = { endsAt, daysLeft }
  }
  return next
}
