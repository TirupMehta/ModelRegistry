// Checks the numeric claims in each record's highlight and benchmarks against the
// live text of its cited sources.
// Usage: node scripts/verify-claims.mjs [modelId ...]
// A number found on a cited page is confirmed. A number not found proves nothing on
// its own (charts, scripted pages, bot walls), so it is listed for a human to check,
// never treated as wrong. Writes nothing; prints a report.
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..")

function load(rel) {
  const src = fs.readFileSync(path.join(root, rel), "utf8")
  const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const mod = { exports: {} }
  vm.runInContext(out, vm.createContext({ module: mod, exports: mod.exports, require, console }))
  return mod.exports
}
const { modelsData } = load("data/models.ts")
const { providerApiIds } = load("data/api-ids.ts")
const ids = process.argv.slice(2).filter((a) => !a.startsWith("--"))
const models = ids.length ? modelsData.filter((m) => ids.includes(m.id)) : modelsData

// Provider strings a page may name this model by. A price is only confirmed when
// it sits next to one of them: matching anywhere on the page once accepted
// OpenAI's $4.00 and $20.00 from other rows while gpt-5.6-sol's own row had moved
// to $5.00 and $30.00.
const apiIds = new Map()
for (const row of providerApiIds) {
  if (!apiIds.has(row.modelId)) apiIds.set(row.modelId, [])
  apiIds.get(row.modelId).push(row.id)
}

const UA = "Mozilla/5.0 (compatible; ModelRegistry-Verify/1.0; +https://modelregistry.tirup.in/methodology)"
const cache = new Map()
async function pageText(url) {
  if (cache.has(url)) return cache.get(url)
  const p = (async () => {
    try {
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), 20000)
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,*/*" }, signal: ctl.signal, redirect: "follow" })
      clearTimeout(t)
      if (!res.ok) return ""
      return (await res.text())
        .replace(/<script[\s\S]*?<\/script[^>]*>/gi, " ")
        .replace(/<style[\s\S]*?<\/style[^>]*>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;|&#160;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
    } catch {
      return ""
    }
  })()
  cache.set(url, p)
  return p
}

// Numbers worth checking: percentages and decimals, and plain numbers of three or more
// digits that are not dates or prices (those have their own checker).
const htmlCache = new Map()
async function pageHtml(url) {
  if (htmlCache.has(url)) return htmlCache.get(url)
  const p = (async () => {
    try {
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), 20000)
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,*/*" }, signal: ctl.signal, redirect: "follow" })
      clearTimeout(t)
      return res.ok ? await res.text() : ""
    } catch {
      return ""
    }
  })()
  htmlCache.set(url, p)
  return p
}
/** Table rows as plain text, so a price can be checked against the row that names it. */
function tableRows(html) {
  const rows = []
  for (const m of html.matchAll(/<tr[\s>][\s\S]*?<\/tr>/gi)) {
    rows.push(
      m[0]
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;|&#160;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim(),
    )
  }
  return rows
}

function claims(model) {
  const text = [model.highlight, ...Object.values(model.benchmarks ?? {})].join(" ")
  const out = new Set()
  for (const m of text.matchAll(/(?<![\d.$])(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s?%?/g)) {
    const raw = m[0].trim()
    const n = m[1]
    if (/^(19|20)\d\d$/.test(n)) continue
    if (!raw.endsWith("%") && !n.includes(".") && n.replace(/,/g, "").length < 3) continue
    out.add(n)
  }
  return [...out]
}

/**
 * Names a pricing page may use for this model: its verified provider ids, its
 * own record id, and any version-shaped last path segment of a cited URL (a
 * model page is usually named after the string it documents, e.g.
 * "/models/gpt-5.6-sol").
 */
function identifiers(model) {
  const out = new Set(apiIds.get(model.id) ?? [])
  out.add(model.id)
  if (model.name) out.add(model.name)
  for (const url of [...(model.sources ?? []).map((s) => s.url), ...(model.fieldSources?.pricing ?? []).map((s) => s.url)]) {
    try {
      const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? ""
      if (/\d/.test(last) && last.length >= 4) out.add(last)
    } catch {
      /* not a URL, ignore */
    }
  }
  return [...out]
}

/** $5 and $5.00 are the same price; $15 must not satisfy a claim of $5. */
function hasPrice(text, n) {
  return [n.toFixed(2), String(n)].some((form) =>
    new RegExp(`(?<![\\d.])${form.replace(/\./g, "\\.")}(?![\\d])`).test(text),
  )
}

let totalMissing = 0
let totalPriceMisses = 0

/**
 * Every number in the record's price must appear beside the model's own name on
 * the pricing page. Returns one line per pricing source, or nothing when the
 * record has no numeric price.
 */
async function priceRows(model) {
  const sources = [...(model.fieldSources?.pricing ?? []), ...(model.sources ?? []).filter((s) => s.sourceType === "pricing")]
  const values = [model.pricing?.input, model.pricing?.output].filter((n) => typeof n === "number")
  if (!values.length || model.pricingCurrency) return []
  const out = []
  const seen = new Set()
  for (const s of sources) {
    if (!s?.url || seen.has(s.url)) continue
    seen.add(s.url)
    const host = (() => {
      try {
        return new URL(s.url).host
      } catch {
        return s.url
      }
    })()
    const html = await pageHtml(s.url)
    if (!html) {
      out.push(`price row: ${host} unreadable (check by hand)`)
      continue
    }
    const names = identifiers(model)
    const rows = tableRows(html).filter((row) => names.some((n) => row.includes(n)))
    // A row that names the model but carries no price (a cloud-provider mapping,
    // a navigation row) cannot confirm a price; only priced rows are evidence.
    const priced = rows.filter((row) => /\$\s?\d/.test(row))
    if (!priced.length) {
      out.push(`price row: ${host} serves no priced table row naming ${names[0]} (client-rendered table, or the price sits outside one), so this page can neither confirm nor contradict it`)
      continue
    }
    const missing = values.filter((n) => !priced.some((row) => hasPrice(row, n)))
    totalPriceMisses += missing.length
    out.push(
      missing.length
        ? `price row: ${missing.map((n) => `$${n.toFixed(2)}`).join(", ")} not in the row naming ${names[0]} on ${host} - row reads "${priced[0].slice(0, 100)}"`
        : `price row: ${values.map((n) => `$${n.toFixed(2)}`).join("/")} in the row naming ${names[0]} on ${host}`,
    )
  }
  return out
}

for (const m of models) {
  const urls = [...new Set([...(m.sources ?? []).map((s) => s.url), ...Object.values(m.fieldSources ?? {}).flatMap((r) => (r ?? []).map((s) => s.url))])]
  const texts = await Promise.all(urls.map(pageText))
  const readable = texts.filter(Boolean).length
  const hay = texts.join(" ")
  const missing = claims(m).filter((n) => !hay.includes(n))
  totalMissing += missing.length
  console.log(`${m.id.padEnd(34)} pages ${readable}/${urls.length}  ${missing.length ? "not found: " + missing.join(", ") : "all numeric claims found"}`)
  for (const line of await priceRows(m)) console.log(`${"".padEnd(34)} ${line}`)
}
console.log(`\n${models.length} checked; ${totalMissing} number(s) not found on a readable cited page (review by hand).`)
if (totalPriceMisses) console.log(`${totalPriceMisses} price(s) not found beside the model's own name on its pricing page (review by hand).`)
