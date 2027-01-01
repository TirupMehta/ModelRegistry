/**
 * scripts/test-price-windows.js
 *
 * A price is a fact with a date, and a promotional rate is a fact with an end
 * date. The registry used to carry a promo window only in the citation's prose,
 * so nothing stopped an expired rate from staying on the site: on 2026-12-04
 * OpenAI's GPT-5.6 record still showed the $4/$20 rate whose cited window had
 * closed on 2026-11-30, while the pricing page had moved to $5/$30.
 *
 * This suite makes the window machine-readable (`promoEndsAt` on the pricing
 * source) and refuses to let it be prose alone:
 *
 *   1. a pricing citation that says "through <date>" must carry `promoEndsAt`
 *   2. `promoEndsAt` must be a real date and not earlier than the read itself
 *   3. once the window closes, the record must have been re-read after it
 *      closed - otherwise the published number is a rate the source no longer
 *      states, and the suite fails until someone re-reads the page and moves
 *      the old rate into data/price-history.ts
 *   4. `recordedPriceHistory` holds past prices only: an entry may never repeat
 *      the price the record publishes today
 *
 * Windows closing within 30 days are listed so the next move is scheduled
 * rather than discovered. Run with --today=YYYY-MM-DD to check another date.
 *
 * --warn-expired (or PRICE_WINDOWS_WARN_EXPIRED=1) downgrades rule 3 only:
 * an expired window prints a warning and an EXPIRED_PROMOS: line instead of
 * failing, while every structural check still fails. The scheduled
 * independent-results refresh runs this way because a promotional window
 * closing is a re-read task for the pricing record, not a defect in the
 * independent values it just read: on 2027-01-01 two windows closed at
 * year-end and the hard failure discarded 57 correctly re-read values and
 * opened no pull request at all. pnpm test (main and human pull requests)
 * keeps the hard failure, so a stale rate still cannot merge silently; the
 * refresh workflow turns the warning into its own tracked issue.
 *
 * Usage: node scripts/test-price-windows.js [--today=2026-12-31] [--warn-expired]
 */
const fs = require("fs")
const path = require("path")
const vm = require("vm")
const ts = require(path.join(__dirname, "..", "node_modules", "typescript"))

const ROOT = path.resolve(__dirname, "..")
const DUE_SOON_DAYS = 30

function load(rel) {
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8")
  const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const mod = { exports: {} }
  vm.runInContext(out, vm.createContext({ module: mod, exports: mod.exports, require, console }))
  return mod.exports
}

const todayFlag = process.argv.find((a) => a.startsWith("--today="))
const today = todayFlag ? new Date(todayFlag.slice("--today=".length) + "T00:00:00Z") : new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z")
const warnExpired = process.argv.includes("--warn-expired") || process.env.PRICE_WINDOWS_WARN_EXPIRED === "1"
const expiredPrices = []

let failures = 0
let checks = 0
const check = (name, ok, detail = "") => {
  checks++
  if (ok) {
    console.log(`  ✓ ${name}`)
    return true
  }
  failures++
  console.log(`  ✗ ${name}${detail ? ` - ${detail}` : ""}`)
  return false
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const isDate = (s) => typeof s === "string" && ISO.test(s) && !Number.isNaN(new Date(s + "T00:00:00Z").getTime())
const day = (s) => new Date(s + "T00:00:00Z")
const daysBetween = (a, b) => Math.round((day(b) - day(a)) / 86400000)

/** "through Dec 31, 2026" / "through 2026-12-31" in a citation's own words. */
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }
function statedWindow(text) {
  const iso = text.match(/\bthrough\s+(\d{4}-\d{2}-\d{2})/i)
  if (iso) return iso[1]
  const words = text.match(/\bthrough\s+([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i)
  if (!words) return null
  const month = MONTHS[words[1].slice(0, 3).toLowerCase()]
  if (!month) return null
  const iso2 = `${words[3]}-${String(month).padStart(2, "0")}-${String(Number(words[2])).padStart(2, "0")}`
  return isDate(iso2) ? iso2 : null
}

const { modelsData } = load("data/models.ts")
const { recordedPriceHistory } = load("data/price-history.ts")

console.log(`🔍 Checking promotional price windows against ${today.toISOString().slice(0, 10)}...\n`)

const upcoming = []

for (const m of modelsData) {
  const sources = [...(m.fieldSources?.pricing ?? []), ...(m.sources ?? []).filter((s) => s.sourceType === "pricing")]
  const seen = new Set()
  for (const s of sources) {
    if (!s || seen.has(s.url + s.title)) continue
    seen.add(s.url + s.title)
    const text = `${s.title ?? ""} ${s.note ?? ""}`
    const stated = statedWindow(text)
    const declared = s.promoEndsAt

    if (stated) {
      check(`${m.id} states its window in a field the test can read`, declared === stated, `citation says through ${stated}; set promoEndsAt: "${stated}" on the pricing source`)
    }

    if (declared === undefined) continue

    if (!check(`${m.id} promoEndsAt is a real date`, isDate(declared), `got ${JSON.stringify(declared)}`)) continue

    // A read taken after the window closed cannot confirm the promotional rate:
    // the page it cites no longer states that rate.
    if (isDate(s.accessedAt)) {
      check(
        `${m.id} pricing citation was read while its window was open`,
        s.accessedAt <= declared,
        `read on ${s.accessedAt}, after the window closed on ${declared}; drop promoEndsAt if the rate is now the list price`,
      )
    }

    const closed = daysBetween(declared, today.toISOString().slice(0, 10)) > 0
    if (closed) {
      const reread = isDate(m.lastVerifiedAt) && m.lastVerifiedAt > declared
      if (!reread && warnExpired) {
        checks++
        expiredPrices.push(`${m.id} (window closed ${declared}, lastVerifiedAt ${m.lastVerifiedAt})`)
        console.log(`  ⚠ ${m.id} promotional window closed ${declared} and was not re-read (lastVerifiedAt ${m.lastVerifiedAt}) - warning only, re-read tracked separately`)
      } else {
        check(
          `${m.id} was re-read after the promotional rate ended`,
          reread,
          `window closed ${declared}, lastVerifiedAt ${m.lastVerifiedAt}; re-read the page, update pricing and move the old rate into data/price-history.ts`,
        )
      }
    } else {
      const due = daysBetween(today.toISOString().slice(0, 10), declared)
      if (due <= DUE_SOON_DAYS) upcoming.push(`${m.id} - ${declared} (${due} day${due === 1 ? "" : "s"})`)
    }
  }
}

// History holds prices that are no longer current; repeating today's number
// would make a "change" look like no change.
for (const m of modelsData) {
  const entries = recordedPriceHistory[m.id]
  if (!entries) continue
  const newest = entries[entries.length - 1]
  const same = m.pricing && newest && newest.input === m.pricing.input && newest.output === m.pricing.output
  check(`${m.id} price history stops before today's price`, !same, `history repeats the current $${newest && newest.input}/$${newest && newest.output}`)
}

// The pages that show a price must also show the date it stops being the price.
// The helper is pure so the same rule is exercised here and rendered there.
console.log("\nPromotional windows reach the reader")
const { activePromo } = load("lib/promo.ts")
const todayIso = today.toISOString().slice(0, 10)
for (const m of modelsData) {
  const declared = [...(m.fieldSources?.pricing ?? []), ...(m.sources ?? []).filter((s) => s.sourceType === "pricing")]
    .map((s) => s && s.promoEndsAt)
    .filter(isDate)
  if (!declared.length) continue
  const next = declared.filter((d) => d >= todayIso).sort()[0] ?? null
  check(`${m.id} resolves to the next open window`, (activePromo(m, todayIso)?.endsAt ?? null) === next)
}

const fixture = { fieldSources: { pricing: [{ promoEndsAt: "2026-12-31" }] }, sources: [] }
check("an open window is reported with its date", activePromo(fixture, "2026-12-07")?.endsAt === "2026-12-31")
check("an open window counts the days left", activePromo(fixture, "2026-12-07")?.daysLeft === 24)
check("a closed window is not published as current", activePromo(fixture, "2027-01-01") === null)
check(
  "an announcement is not a price schedule",
  activePromo({ fieldSources: {}, sources: [{ sourceType: "announcement", promoEndsAt: "2026-12-31" }] }, "2026-12-07") === null,
)
check(
  "the earliest open window is the scheduled change",
  activePromo({ fieldSources: { pricing: [{ promoEndsAt: "2027-05-17" }, { promoEndsAt: "2026-12-31" }] }, sources: [] }, "2026-12-07")?.endsAt === "2026-12-31",
)

const page = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8")
check("the model page resolves the window on the server", page("app/models/[id]/page.tsx").includes("activePromo("))
check("the model view prints the end date", page("components/model-page-view.tsx").includes("promotional rate ends"))
check("the pricing page prints the end date", page("app/pricing/page.tsx").includes("Promotional rate ends"))
check("the markdown pricing table carries the end date", page("lib/markdown.ts").includes('"Promo ends"'))
check("comparisons carry the end date", page("lib/seo.ts").includes('"Promotional rate ends"'))
check("the API contract documents the stored end date", page("public/openapi.json").includes('"promoEndsAt"'))

check(
  "every price-window date is a calendar date, not a partial one",
  modelsData
    .flatMap((m) => [...(m.fieldSources?.pricing ?? []), ...(m.sources ?? []).filter((s) => s.sourceType === "pricing")])
    .filter((s) => s && s.promoEndsAt !== undefined)
    .every((s) => isDate(s.promoEndsAt)),
)

// Source-freshness queue: the same dated facts, turned into a worklist.
console.log("\nSource-freshness queue")
const { load: loadModule } = require("./lib/ts-load")
const { buildFreshnessQueue } = loadModule("lib/freshness.ts")
const fixtureModels = [
  {
    id: "a",
    name: "Model A",
    lastVerifiedAt: "2026-11-01",
    sources: [{ sourceType: "pricing", url: "https://example.com/a" }],
    fieldSources: { pricing: [{ promoEndsAt: "2026-12-31" }] },
  },
  {
    id: "b",
    name: "Model B",
    lastVerifiedAt: "2026-12-01",
    sources: [{ sourceType: "announcement", url: "https://example.com/b" }],
    fieldSources: { releaseDate: [{ url: "https://example.com/b" }] },
  },
  { id: "c", name: "Model C", lastVerifiedAt: "2026-12-05", sources: [], fieldSources: {} },
]
const queue = buildFreshnessQueue(fixtureModels, { today: "2026-12-07", reviewWindowDays: 30, dueSoonDays: 30 })
check(
  "freshness flags a promo window closing inside 30 days",
  queue.promos.length === 1 && queue.promos[0].endsAt === "2026-12-31" && queue.promos[0].daysLeft === 24 && queue.promos[0].dueSoon === true,
)
check(
  "freshness flags records older than the review window",
  queue.stale.length === 1 && queue.stale[0].modelId === "a" && queue.stale[0].daysSince === 36,
)
check("freshness reports the oldest source review", queue.oldestReview?.modelId === "a" && queue.oldestReview?.lastVerifiedAt === "2026-11-01")
check(
  "freshness flags records missing a citation block",
  queue.citationGaps.length === 1 && queue.citationGaps[0].modelId === "c" && queue.citationGaps[0].missing.includes("sources"),
)
const liveQueue = buildFreshnessQueue(modelsData, { today: todayIso, reviewWindowDays: 30, dueSoonDays: 30 })
const oldestInData = modelsData.reduce((min, m) => (m.lastVerifiedAt < min ? m.lastVerifiedAt : min), modelsData[0].lastVerifiedAt)
check(
  "live queue reports the oldest review date and only open windows",
  liveQueue.oldestReview?.lastVerifiedAt === oldestInData &&
    liveQueue.promos.every((promo) => promo.endsAt >= todayIso && promo.daysLeft >= 0),
)
check(
  "freshness script is wired into package.json",
  fs.readFileSync(path.join(ROOT, "package.json"), "utf8").includes('"freshness": "node scripts/freshness.mjs"') &&
    fs.existsSync(path.join(ROOT, "scripts/freshness.mjs")),
)

if (upcoming.length) {
  console.log("\n  Windows closing within 30 days (schedule the re-read):")
  for (const line of upcoming) console.log(`    - ${line}`)
}

if (expiredPrices.length) {
  console.log(`EXPIRED_PROMOS: ${expiredPrices.join("; ")}`)
}

if (failures) {
  console.error(`\n❌ test-price-windows failed with ${failures} problem(s) in ${checks} checks.`)
  process.exit(1)
}
console.log(
  expiredPrices.length
    ? `\n✔ Price windows hold: ${checks} checks, ${expiredPrices.length} expired window(s) warned above for a separate re-read.`
    : `\n✔ Price windows hold: ${checks} checks, no promotional rate outlived its citation.`,
)
