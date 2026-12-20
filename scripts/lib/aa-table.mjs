/**
 * Shared reader for Artificial Analysis comparison tables, used by
 * refresh-independent.mjs and intake.mjs. Values are copied as printed.
 */
export const ROW_KEYS = new Map([
  ["intelligence index", "intelligenceIndex"],
  ["aa-briefcase v1.1", "aaBriefcase"],
  ["automationbench-aa v1.5", "automationBench"],
  ["automationbench-aa", "automationBench"],
  ["terminal-bench 4.1", "terminalBench41"],
  ["frontiercode-aa 2.0", "frontierCode"],
  ["frontiercode 2.0", "frontierCode"],
  ["aa-omniscience v1.1", "omniscience"],
  ["gdp.pdf v1.1", "gdpPdf"],
  ["gdp.pdf", "gdpPdf"],
  ["hle-diamond", "hleDiamond"],
  ["frontierphysics", "frontierPhysics"],
  ["terminal-bench-science 0.1", "terminalBenchScience"],
  ["cost per task", "costPerTask"],
  ["cost per task usd", "costPerTask"],
  ["time per task minutes", "minutesPerTask"],
  ["time per task", "minutesPerTask"],
])

/**
 * The suite version a page was rendered for, e.g. "Intelligence Index v5.1".
 * Pages repeat the label; null means the page does not state one.
 */
export function parseSuite(html) {
  const match = html.match(/Intelligence Index v(\d+(?:\.\d+)+)/i)
  return match ? `Intelligence Index v${match[1]}` : null
}

export const norm = (text) => text.toLowerCase().replace(/[^a-z0-9.]+/g, "")

/**
 * AA prints ", Default Fallback" after the configuration in prose and record
 * pages, but omits it in table headers, so a record label must be trimmed
 * before it can be compared with a column.
 */
const withoutFallback = (text) => text.replace(/\(([^)]*),\s*default fallback\)/i, "($1)")

/** True when an AA table label is the configuration a record was read for. */
export function matchesLabel(label, evaluatedAs) {
  const column = norm(label)
  return column.includes(norm(evaluatedAs)) || column.includes(norm(withoutFallback(evaluatedAs)))
}

const clean = (html) =>
  html
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()

function parseValue(text) {
  const t = text.replace(/−/g, "-").replace(/[,$\s]/g, "").replace(/min$/i, "").replace(/%$/, "")
  if (t === "" || t === "--" || t === "-") return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** One AA comparison page -> { columns: [label], rows: {key: [value|null per column]} }. */
export function parseComparison(html) {
  const start = html.indexOf("<table")
  const end = html.indexOf("</table>", start)
  if (start < 0 || end < 0) return null
  const table = html.slice(start, end)
  const head = table.slice(table.indexOf("<thead"), table.indexOf("</thead>"))
  const cornerIsTh = !/^<thead[^>]*><tr[^>]*><td/.test(head)
  const columns = head
    .split(/<th[\s>]/)
    .slice(cornerIsTh ? 2 : 1) // a <th> corner shifts the split by one; a <td> corner does not
    .map((cell) => clean(cell.replace(/^[^>]*>/, "")))
    .filter((label) => label && label !== "Add model")
  const rows = {}
  for (const match of table.matchAll(/<tr[^>]*>\s*<th scope="row"[^>]*>([\s\S]*?)<\/th>([\s\S]*?)<\/tr>/g)) {
    const key = ROW_KEYS.get(clean(match[1]).toLowerCase())
    if (!key || rows[key]) continue
    const cells = [...match[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => parseValue(clean(c[1])))
    rows[key] = cells
  }
  return { columns, rows }
}

/**
 * One AA model page -> the reasoning variants listed in its table, each row
 * keyed by the printed header. Used for models the evaluator has stopped
 * offering a comparison page for: their own page still carries the headline
 * Intelligence Index and the time per task, and nothing else in this suite.
 */
export function parseModelVariants(html) {
  for (const table of html.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const head = table[0].match(/<thead[\s\S]*?<\/thead>/)
    if (!head) continue
    const headers = [...head[0].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((cell) => clean(cell[1]))
    if (!headers.includes("Model Name") || !headers.includes("Intelligence")) continue
    const rows = []
    const body = table[0].slice(table[0].indexOf("</thead>"))
    for (const row of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => clean(cell[1]))
      // Header and body must line up before a cell can be trusted to a column.
      if (cells.length !== headers.length) continue
      rows.push(Object.fromEntries(headers.map((header, index) => [header, cells[index]])))
    }
    return { headers, rows }
  }
  return null
}
