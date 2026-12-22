/**
 * scripts/refresh-independent.mjs
 *
 * Re-reads the independent results behind the standing and /best from the
 * evaluator's own pages and reports what moved, so the numbers do not quietly
 * go stale. Artificial Analysis comparison pages are server-rendered tables, so
 * they can be read directly; arena.ai blocks automated clients, so that source
 * is checked for age only and refreshed by hand.
 *
 * A comparison page carries two models. Where the evaluator has withdrawn the
 * comparison for a retired model, the record points at the model's own page and
 * only the two figures that page still prints are re-read, and said so in the
 * output rather than being passed off as a full re-read.
 *
 *   node scripts/refresh-independent.mjs            report only; exit 1 if anything changed
 *   node scripts/refresh-independent.mjs --write    patch data/independent-benchmarks.ts
 *
 * A value is only ever copied as printed on the page. If a page cannot be read,
 * or a model column cannot be matched, the record is left alone and listed.
 *
 * The read date travels with the read: a record read today has its per-record
 * date moved to today, so nothing attributes a fresh figure to an earlier
 * visit, and a record that could not be read keeps the date it had. Because the
 * page also feeds the normalized benchmark store, rebuild it and re-sign the
 * snapshot afterwards - the workflow does both.
 */
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { matchesLabel, parseComparison, parseModelVariants, parseSuite } from "./lib/aa-table.mjs"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const DATA_FILE = path.join(ROOT, "data", "independent-benchmarks.ts")
const WRITE = process.argv.includes("--write")
const UA = "Mozilla/5.0 (compatible; ModelRegistryRefresh/1.0; +https://modelregistry.tirup.in)"
const STALE_DAYS = { arena: 14, aa: 7 }

function loadData() {
  const out = ts.transpileModule(fs.readFileSync(DATA_FILE, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const mod = { exports: {} }
  new Function("module", "exports", "require", out)(mod, mod.exports, require)
  return mod.exports
}

async function fetchPage(url) {
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow" })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

const daysSince = (iso) => Math.floor((Date.now() - new Date(`${iso}T00:00:00Z`).getTime()) / 86_400_000)

const data = loadData()
const { independentRecords, INDEPENDENT_EVALUATOR, ARENA_EVALUATOR, notEvaluatedRecords = [] } = data
const changes = []
const unread = []
const partial = []
const pages = new Map()
const modelPages = new Map()
/** Records whose figures were read from the evaluator today. */
const readToday = new Set()

for (const record of independentRecords) {
  // Comparison pages are the full suite. A model page only ever covers the
  // models whose comparison page the evaluator has withdrawn (retired models
  // still get benchmarked, but no longer take part in comparisons).
  // Any comparison page, including the /models/releases/comparisons/ form.
  const bucket = record.sourceUrl.includes("/comparisons/")
    ? pages
    : /\/models\/[a-z0-9.-]+$/.test(record.sourceUrl)
      ? modelPages
      : null
  if (!bucket) continue
  if (!bucket.has(record.sourceUrl)) bucket.set(record.sourceUrl, [])
  bucket.get(record.sourceUrl).push(record)
}

const toNumber = (text) => {
  const cleaned = (text ?? "").replace(/[,$\s]/g, "").replace(/min$/i, "")
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}

function recordChange(record, key, next, isMeta) {
  if (next === null || next === undefined) return
  const prev = isMeta ? record[key] : record.values[key]
  // Whole-number percentages are the page rounding, not a change.
  if (record.rounded && typeof prev === "number" && Math.round(next) === Math.round(prev)) return
  if (prev !== next) changes.push({ record, key, isMeta, prev: prev ?? null, next })
}

for (const [url, records] of pages) {
  let html
  try {
    html = await fetchPage(url)
  } catch (error) {
    for (const r of records) unread.push(`${r.modelId}: page not readable (${error.message})`)
    continue
  }
  // A new evaluator suite is a new ruler, not a routine value change. Stop
  // before producing a wall of diffs: the registry must move its suite label,
  // recalibrate Meridian (new version + ledger) and migrate every row on purpose.
  const pageSuite = parseSuite(html)
  if (pageSuite && pageSuite !== INDEPENDENT_EVALUATOR.suite) {
    console.error(`Evaluator suite changed: the page reports "${pageSuite}" but the registry is on "${INDEPENDENT_EVALUATOR.suite}".`)
    console.error("Migrate the suite deliberately: update INDEPENDENT_EVALUATOR.suite and the scored tests, refresh the rows,")
    console.error("bump MERIDIAN_VERSION, run scripts/calibrate-meridian.js --write, then test-meridian --write-ledger and re-sign the snapshot.")
    process.exit(2)
  }
  let parsed
  try {
    parsed = parseComparison(html)
  } catch (error) {
    for (const r of records) unread.push(`${r.modelId}: page not parseable (${error.message})`)
    continue
  }
  if (!parsed || parsed.columns.length === 0) {
    for (const r of records) unread.push(`${r.modelId}: no table found on ${url}`)
    continue
  }
  for (const record of records) {
    const index = parsed.columns.findIndex((label) => matchesLabel(label, record.evaluatedAs))
    if (index < 0) {
      unread.push(`${record.modelId}: column "${record.evaluatedAs}" not found (page has: ${parsed.columns.join("; ")})`)
      continue
    }
    readToday.add(record.modelId)
    for (const [key, cells] of Object.entries(parsed.rows)) {
      recordChange(record, key, cells[index], key === "costPerTask" || key === "minutesPerTask")
    }
  }
}

for (const [url, records] of modelPages) {
  let parsed
  try {
    parsed = parseModelVariants(await fetchPage(url))
  } catch (error) {
    for (const r of records) unread.push(`${r.modelId}: model page not readable (${error.message})`)
    continue
  }
  if (!parsed) {
    // Boards such as /models/speech-to-speech are not per-model pages and were
    // never part of this check; only a benchmark record pointing at a dead
    // model page is worth reporting.
    for (const r of records) {
      if (Object.keys(r.values ?? {}).length > 0) unread.push(`${r.modelId}: no variant table found on ${url}`)
    }
    continue
  }
  for (const record of records) {
    const row = parsed.rows.find((cells) => matchesLabel(cells["Model Name"], record.evaluatedAs))
    if (!row) {
      unread.push(`${record.modelId}: variant "${record.evaluatedAs}" not listed (page has: ${parsed.rows.map((cells) => cells["Model Name"]).join("; ")})`)
      continue
    }
    partial.push(`${record.modelId}: comparison page withdrawn, so only the Intelligence Index and time per task were re-read`)
    readToday.add(record.modelId)
    recordChange(record, "intelligenceIndex", toNumber(row.Intelligence), false)
    recordChange(record, "minutesPerTask", toNumber(row["Time per Task Minutes"]), true)
  }
}

// Models the evaluator had no result for: read the pages again. Only a model
// page that now prints a numeric Intelligence Index is proof of a complete
// result; a name on a leaderboard index is not, and a rendered "N/A" often has
// markup between its characters, so the number is parsed, not pattern-matched.
const nowEvaluated = []
const stillAbsent = []
for (const record of notEvaluatedRecords) {
  let evaluated = false
  for (const url of record.checked) {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow" })
      if (!res.ok || !/\/models\/[a-z0-9.-]+$/.test(url)) continue
      const parsed = parseModelVariants(await res.text())
      const row = parsed?.rows.find((cells) =>
        record.names.some((name) => matchesLabel(cells["Model Name"] ?? "", name)),
      )
      const value = String(row?.Intelligence ?? "").trim()
      if (/^\d+(?:\.\d+)?$/.test(value)) evaluated = true
    } catch {
      // an unreachable page proves nothing: leave the record as it is
    }
  }
  ;(evaluated ? nowEvaluated : stillAbsent).push(record)
}

console.log(`Independent results refresh (${WRITE ? "write" : "report"})`)
console.log(`  Artificial Analysis data read ${INDEPENDENT_EVALUATOR.retrievedAt} (${daysSince(INDEPENDENT_EVALUATOR.retrievedAt)} days ago)`)
if (ARENA_EVALUATOR) {
  const age = daysSince(ARENA_EVALUATOR.asOf)
  console.log(
    `  arena.ai leaderboard dated ${ARENA_EVALUATOR.asOf} (${age} days ago)${age > STALE_DAYS.arena ? "  STALE: refresh by hand, the site blocks automated reads" : ""}`,
  )
}
console.log(`  ${pages.size} pages read, ${modelPages.size} model page(s) checked, ${changes.length} changed value(s), ${unread.length} unread record(s)\n`)
for (const c of changes) {
  console.log(`  ${c.record.modelId}.${c.key}: ${c.prev ?? "(none)"} -> ${c.next}`)
}
if (unread.length) {
  console.log("\nNot refreshed:")
  for (const line of unread) console.log(`  ${line}`)
}
if (partial.length) {
  console.log("\nPartly checked (the evaluator withdrew the comparison page):")
  for (const line of partial) console.log(`  ${line}`)
}
if (nowEvaluated.length) {
  console.log("\nNOW EVALUATED (the evaluator's page shows a result; replace the not-evaluated record with a real row):")
  for (const record of nowEvaluated) console.log(`  ${record.modelId}: ${record.checked.join(" , ")}`)
}
console.log(`\n${stillAbsent.length} model(s) the evaluator still has no result for were re-checked.`)

if (WRITE && changes.length > 0) {
  let source = fs.readFileSync(DATA_FILE, "utf8")
  const crlf = source.includes("\r\n")
  if (crlf) source = source.replace(/\r\n/g, "\n")
  for (const c of changes) {
    const start = source.indexOf(`modelId: "${c.record.modelId}"`)
    if (start < 0) throw new Error(`Could not locate modelId "${c.record.modelId}" in ${DATA_FILE}`)
    const end = source.indexOf("\n  },", start)
    if (end < 0) throw new Error(`Could not locate end of block for "${c.record.modelId}" in ${DATA_FILE}`)
    let block = source.slice(start, end)
    if (c.isMeta) {
      const re = new RegExp(`(${c.key}:\\s*)[-\\d.]+`)
      block = re.test(block) ? block.replace(re, `$1${c.next}`) : block.replace(/\n$/, "") + `\n    ${c.key}: ${c.next},`
    } else {
      const re = new RegExp(`(\\b${c.key}:\\s*)[-\\d.]+`)
      block = re.test(block)
        ? block.replace(re, `$1${c.next}`)
        : block.replace(/(values: \{ )/, `$1${c.key}: ${c.next}, `)
    }
    source = source.slice(0, start) + block + source.slice(end)
  }
  const today = new Date().toISOString().slice(0, 10)
  source = source.replace(/(retrievedAt:\s*")\d{4}-\d{2}-\d{2}(")/, `$1${today}$2`)
  // A record that carries its own, older date was read today all the same: the
  // override exists because it was added after the last shared read. Leaving it
  // behind would attribute a figure read now to an earlier visit, so the date
  // moves with the read. Records that could not be read keep their last date.
  let restamped = 0
  for (const record of independentRecords) {
    if (!readToday.has(record.modelId) || !record.retrievedAt) continue
    const start = source.indexOf(`modelId: "${record.modelId}"`)
    if (start < 0) continue
    const end = source.indexOf("\n  },", start)
    const block = source.slice(start, end)
    const next = block.replace(/(retrievedAt:\s*")\d{4}-\d{2}-\d{2}(")/, `$1${today}$2`)
    if (next === block) continue
    source = source.slice(0, start) + next + source.slice(end)
    restamped++
  }
  for (const record of stillAbsent) {
    source = source.replace(new RegExp(`(modelId: "${record.modelId}",[^\\n]*checkedAt: ")\\d{4}-\\d{2}-\\d{2}(")`), `$1${today}$2`)
  }
  if (crlf) source = source.replace(/\n/g, "\r\n")
  fs.writeFileSync(DATA_FILE, source)
  console.log(`\nWrote ${changes.length} change(s) to data/independent-benchmarks.ts and set retrievedAt to ${today}.`)
  if (restamped > 0) console.log(`  Moved ${restamped} record date(s) read today to ${today}.`)
  console.log("Next: node scripts/build-benchmarks.mjs && node scripts/write-revision.js && npm test")
  process.exit(0)
}

process.exit(changes.length > 0 || unread.length > 0 ? 1 : 0)
