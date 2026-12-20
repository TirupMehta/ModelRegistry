import type { ModelItem } from "@/data/models"
import { activePromo } from "./promo"

/**
 * Source-freshness queue.
 *
 * A registry is only as current as its last read. This turns the two dated
 * facts already stored on each record into one actionable list: open
 * promotional windows that close soon, and records whose sources have not been
 * reviewed within the window. It reads the data; it never edits a record.
 */

export interface PromoWatch {
  modelId: string
  modelName: string
  endsAt: string
  daysLeft: number
  dueSoon: boolean
}

export interface StaleReview {
  modelId: string
  modelName: string
  lastVerifiedAt: string
  daysSince: number
}

export interface CitationGap {
  modelId: string
  modelName: string
  missing: string[]
}

export interface FreshnessQueue {
  today: string
  reviewWindowDays: number
  dueSoonDays: number
  oldestReview: StaleReview | null
  promos: PromoWatch[]
  stale: StaleReview[]
  citationGaps: CitationGap[]
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

function dayMs(value: string | undefined): number | null {
  if (!value || !ISO_DATE.test(value)) return null
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isNaN(time) ? null : time
}

function daysBetween(from: number, to: number): number {
  return Math.round((to - from) / DAY_MS)
}

export function buildFreshnessQueue(
  models: ModelItem[],
  {
    today,
    reviewWindowDays = 30,
    dueSoonDays = 30,
  }: { today: string; reviewWindowDays?: number; dueSoonDays?: number },
): FreshnessQueue {
  const todayMs = dayMs(today)
  if (todayMs === null) throw new Error(`Invalid today date: ${today}`)

  const promos: PromoWatch[] = []
  const stale: StaleReview[] = []
  const citationGaps: CitationGap[] = []
  let oldestReview: StaleReview | null = null

  for (const model of models) {
    const missing: string[] = []
    if (!model.sources || model.sources.length === 0) missing.push("sources")
    if (!model.fieldSources || Object.keys(model.fieldSources).length === 0) missing.push("fieldSources")
    const verifiedMs = dayMs(model.lastVerifiedAt)
    if (verifiedMs === null) missing.push("lastVerifiedAt")
    if (missing.length > 0) {
      citationGaps.push({ modelId: model.id, modelName: model.name, missing })
    }

    if (verifiedMs !== null) {
      const review: StaleReview = {
        modelId: model.id,
        modelName: model.name,
        lastVerifiedAt: model.lastVerifiedAt,
        daysSince: daysBetween(verifiedMs, todayMs),
      }
      if (!oldestReview || review.lastVerifiedAt < oldestReview.lastVerifiedAt) {
        oldestReview = review
      }
      if (review.daysSince > reviewWindowDays) stale.push(review)
    }

    const promo = activePromo(model, today)
    if (promo) {
      promos.push({
        modelId: model.id,
        modelName: model.name,
        endsAt: promo.endsAt,
        daysLeft: promo.daysLeft,
        dueSoon: promo.daysLeft <= dueSoonDays,
      })
    }
  }

  promos.sort((a, b) => a.endsAt.localeCompare(b.endsAt) || a.modelName.localeCompare(b.modelName))
  stale.sort((a, b) => b.daysSince - a.daysSince || a.modelName.localeCompare(b.modelName))
  citationGaps.sort((a, b) => a.modelName.localeCompare(b.modelName))

  return { today, reviewWindowDays, dueSoonDays, oldestReview, promos, stale, citationGaps }
}
