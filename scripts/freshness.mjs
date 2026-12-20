#!/usr/bin/env node
/**
 * scripts/freshness.mjs
 *
 * Print the source-freshness queue: open promotional windows that need a
 * re-read, records overdue for source review, and records with a missing
 * citation block. Reads the dataset only; never rewrites a record.
 *
 * Usage:
 *   node scripts/freshness.mjs [--today=YYYY-MM-DD] [--days=30] [--json] [--strict]
 *
 * --strict exits 1 when an overdue record, a due-soon promo window or a
 * citation gap is present, so CI can schedule the re-read instead of
 * discovering it after a price has already expired.
 */
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { load } = require("./lib/ts-load.js")

function usage() {
  console.error("Usage: node scripts/freshness.mjs [--today=YYYY-MM-DD] [--days=30] [--json] [--strict]")
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const args = process.argv.slice(2)
let today = new Date().toISOString().slice(0, 10)
let days = 30
let json = false
let strict = false

for (const arg of args) {
  if (arg === "--json") json = true
  else if (arg === "--strict") strict = true
  else if (arg === "--help" || arg === "-h") {
    usage()
    process.exit(0)
  } else if (arg.startsWith("--today=")) {
    const value = arg.slice("--today=".length)
    if (!ISO_DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
      console.error(`Invalid --today value: ${value}`)
      process.exit(2)
    }
    today = value
  } else if (arg.startsWith("--days=")) {
    const value = Number(arg.slice("--days=".length))
    if (!Number.isInteger(value) || value <= 0) {
      console.error(`Invalid --days value: ${arg.slice("--days=".length)}`)
      process.exit(2)
    }
    days = value
  } else {
    console.error(`Unknown argument: ${arg}`)
    usage()
    process.exit(2)
  }
}

const { modelsData } = load("data/models.ts")
const { buildFreshnessQueue } = load("lib/freshness.ts")
const queue = buildFreshnessQueue(modelsData, { today, reviewWindowDays: days, dueSoonDays: 30 })
const dueSoon = queue.promos.filter((promo) => promo.dueSoon)

if (json) {
  console.log(JSON.stringify({ ...queue, dueSoon }, null, 2))
} else {
  console.log(`Source freshness queue - today ${queue.today}, review window ${queue.reviewWindowDays} days\n`)
  if (queue.oldestReview) {
    console.log(
      `Oldest source review: ${queue.oldestReview.lastVerifiedAt} (${queue.oldestReview.daysSince} days) - ${queue.oldestReview.modelName} [${queue.oldestReview.modelId}]`,
    )
  }
  console.log(`\nPromotional windows closing within ${queue.dueSoonDays} days (${dueSoon.length}):`)
  if (dueSoon.length === 0) console.log("  none")
  for (const promo of dueSoon) {
    console.log(`  - ${promo.modelId}: ends ${promo.endsAt} (${promo.daysLeft} day${promo.daysLeft === 1 ? "" : "s"} left)`)
  }
  console.log(`\nRecords overdue for review (${queue.stale.length} older than ${queue.reviewWindowDays} days):`)
  if (queue.stale.length === 0) console.log("  none")
  for (const record of queue.stale) {
    console.log(`  - ${record.modelId}: last reviewed ${record.lastVerifiedAt} (${record.daysSince} days)`)
  }
  console.log(`\nRecords missing citation blocks (${queue.citationGaps.length}):`)
  if (queue.citationGaps.length === 0) console.log("  none")
  for (const gap of queue.citationGaps) {
    console.log(`  - ${gap.modelId}: missing ${gap.missing.join(", ")}`)
  }
}

if (strict && (queue.stale.length > 0 || dueSoon.length > 0 || queue.citationGaps.length > 0)) {
  console.error("\nFreshness queue is not clear (--strict).")
  process.exit(1)
}
