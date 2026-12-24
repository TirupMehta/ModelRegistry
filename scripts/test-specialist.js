/**
 * scripts/test-specialist.js
 *
 * Specialist boards: voice, text-to-video and decision models. Proves that
 * every structured evaluator reading on a current model appears on its board
 * exactly once, that superseded/historical readings stay off the board, that
 * ordering and competition places are computed from the readings, that the
 * machine-readable projection mirrors the boards, and that decision models
 * never enter a comparison against a text model.
 */
const fs = require("fs")
const path = require("path")
const { load } = require("./lib/ts-load")

const ROOT = path.resolve(__dirname, "..")
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8")

let failures = 0
let checks = 0
function check(name, ok, detail = "") {
  checks++
  if (ok) {
    console.log(`  ok: '${name}'`)
    return true
  }
  failures++
  console.error(`  FAIL: '${name}'${detail ? ` -> ${detail}` : ""}`)
  return false
}

const { modelsData } = load("data/models.ts")
const { independentRecords } = load("data/independent-benchmarks.ts")
const { isCurrent } = load("lib/currency.ts")
const specialist = load("lib/specialist.ts")
const seo = load("lib/seo.ts")
const { pageCard } = load("lib/share.ts")

const EXPECTED = [
  ["speech-to-speech", "voice", "/best/voice"],
  ["text-to-video", "video", "/best/video"],
  ["decision-index", "decisions", "/best/decisions"],
]

const boards = specialist.buildSpecialistBoards(modelsData)
const byId = new Map(boards.map((board) => [board.id, board]))
const currentIds = new Set(modelsData.filter(isCurrent).map((model) => model.id))

console.log("Specialist board definitions")
for (const [id, slug, boardPath] of EXPECTED) {
  const board = byId.get(id)
  if (!check(`board-${id}-exists`, Boolean(board))) continue
  check(`board-${id}-slug`, board.slug === slug && board.path === boardPath, `${board.slug} ${board.path}`)
  check(`board-${id}-nonempty`, board.entries.length > 0, `${board.entries.length} entries`)
  check(`board-${id}-source`, /^https:\/\/artificialanalysis\.ai\//.test(board.sourceUrl) && /^\d{4}-\d{2}-\d{2}$/.test(board.retrievedAt))
  check(
    `board-${id}-slug-resolves`,
    specialist.specialistBoardBySlug(slug, modelsData)?.id === id && specialist.requireSpecialistBoard(slug).id === id,
  )
}

console.log("\nStructured readings appear once and only when current")
const readingsByBoard = new Map(EXPECTED.map(([id]) => [id, []]))
const readingValue = new Map()
for (const record of independentRecords) {
  for (const extra of record.extras ?? []) {
    if (!extra.reading) continue
    readingsByBoard.get(extra.reading.board)?.push({ modelId: record.modelId, reading: extra.reading, extra })
    readingValue.set(`${record.modelId}:${extra.reading.board}`, extra)
  }
}
for (const [id] of EXPECTED) {
  const board = byId.get(id)
  const entries = board ? board.entries : []
  const entriesById = new Map(entries.map((entry) => [entry.model.id, entry]))
  const expectedCurrent = readingsByBoard.get(id).filter((reading) => currentIds.has(reading.modelId))
  check(
    `board-${id}-covers-all-current-readings`,
    expectedCurrent.every((reading) => entriesById.has(reading.modelId)),
    expectedCurrent
      .filter((reading) => !entriesById.has(reading.modelId))
      .map((reading) => reading.modelId)
      .join(", "),
  )
  check(
    `board-${id}-has-no-unstructured-or-stale-entry`,
    entries.every((entry) => {
      const reading = readingsByBoard.get(id).find((item) => item.modelId === entry.model.id)
      return Boolean(reading) && currentIds.has(entry.model.id)
    }),
    entries
      .filter((entry) => !readingsByBoard.get(id).some((item) => item.modelId === entry.model.id))
      .map((entry) => entry.model.id)
      .join(", "),
  )
  check(
    `board-${id}-entry-scores-match-reading`,
    entries.every((entry) => {
      const reading = readingsByBoard.get(id).find((item) => item.modelId === entry.model.id)
      return reading && reading.reading.score === entry.score && reading.extra.value === entry.displayValue
    }),
  )
}

console.log("\nOrdering, places and cell formatting")
for (const board of boards) {
  const sorted = board.entries.every(
    (entry, index) => index === 0 || board.entries[index - 1].score >= entry.score,
  )
  check(`board-${board.id}-sorted-descending`, sorted)
  check(
    `board-${board.id}-competition-place`,
    board.entries.every((entry) => entry.fieldRank === 1 + board.entries.filter((other) => other.score > entry.score).length),
  )
  const scoreColumn = board.columns.find((column) => column.kind === "score" || column.kind === "scoreInterval")
  const leader = board.entries[0]
  if (leader && scoreColumn) {
    const cell = specialist.specialistCell(leader, scoreColumn)
    const expectedCell =
      scoreColumn.kind === "scoreInterval" && typeof leader.interval === "number"
        ? `${leader.score} ±${leader.interval}`
        : String(leader.score)
    check(`board-${board.id}-leader-value`, cell === expectedCell && specialist.specialistLeadValue(board) === expectedCell, cell)
  }
}
const metricColumn = { key: "missing", label: "Missing", align: "right", kind: "metric", metric: "notAPrintedMetric", format: "integer" }
check(
  "missing-metric-prints-a-dash",
  byId.get("speech-to-speech").entries.every((entry) => specialist.specialistCell(entry, metricColumn) === "-"),
)

console.log("\nDecision models are their own comparison class")
const decisionModels = modelsData.filter((model) => model.categoryLabel === "Decision Model")
check("decision-models-use-decision-class", decisionModels.length > 0 && decisionModels.every((model) => seo.outputClass(model) === "decision"))
check("decision-class-label", seo.OUTPUT_CLASS_LABEL.decision === "Decision models")
const textModel = modelsData.find((model) => seo.outputClass(model) === "text" && isCurrent(model))
const decisionPairs = []
for (let i = 0; i < decisionModels.length; i++) {
  for (let j = i + 1; j < decisionModels.length; j++) {
    if (decisionModels[i].companyId !== decisionModels[j].companyId) {
      decisionPairs.push([decisionModels[i], decisionModels[j]])
    }
  }
}
check(
  "decision-model-never-pairs-with-text",
  decisionModels.every((decision) => !seo.isComparablePair(decision, textModel)),
)
check(
  "decision-models-pair-with-other-labs-decision-models",
  decisionPairs.length > 0 && decisionPairs.every(([first, second]) => seo.isComparablePair(first, second)),
)
const mixedPairs = seo.comparisonPairs(modelsData).filter(({ a, b }) => seo.outputClass(a) !== seo.outputClass(b))
check("comparison-pairs-never-mix-output-classes", mixedPairs.length === 0, mixedPairs.map(({ a, b }) => `${a.id}/${b.id}`).join(", "))
check(
  "decision-board-entries-are-decision-class",
  (byId.get("decision-index")?.entries ?? []).every((entry) => seo.outputClass(entry.model) === "decision"),
)

console.log("\nMachine-readable projection and page links")
const standing = specialist.specialistStanding(modelsData)
check("standing-has-three-boards", standing.boards.length === 3)
for (const board of boards) {
  const projected = standing.boards.find((candidate) => candidate.id === board.id)
  check(
    `standing-${board.id}-matches-board`,
    Boolean(projected) &&
      projected.slug === board.slug &&
      projected.path === board.path &&
      projected.rows.length === board.entries.length &&
      projected.rows.every(
        (row, index) =>
          row.id === board.entries[index].model.id &&
          row.place === board.entries[index].fieldRank &&
          row.score === board.entries[index].score &&
          row.printed === board.entries[index].displayValue,
      ),
  )
}
for (const board of boards) {
  const leader = board.entries[0]
  check(
    `model-link-${board.slug}`,
    Boolean(leader) && specialist.specialistBoardForModel(leader.model.id)?.path === board.path,
  )
  const card = pageCard(board.path)
  check(
    `share-card-${board.slug}`,
    Boolean(card) && card.big === specialist.specialistLeadValue(board) && card.title === board.title,
  )
}
const textOnly = modelsData.find((model) => isCurrent(model) && !boards.some((board) => board.entries.some((entry) => entry.model.id === model.id)))
check("text-model-has-no-specialist-board", textOnly ? specialist.specialistBoardForModel(textOnly.id) === null : true)

console.log("\nWiring: pages, switcher, sitemap, API and docs")
for (const [, slug, boardPath] of EXPECTED) {
  const pageFile = `app/best/${slug}/page.tsx`
  const source = fs.existsSync(path.join(ROOT, pageFile)) ? read(pageFile) : ""
  check(`page-${slug}-exists`, source.length > 0)
  check(
    `page-${slug}-metadata`,
    source.includes(`requireSpecialistBoard("${slug}")`) &&
      source.includes(`withShare(`) &&
      source.includes(`{ page: "${boardPath}" }`),
  )
}
const switcher = read("components/rankings-switcher.tsx")
check("switcher-lists-all-boards", EXPECTED.every(([id, , boardPath]) => switcher.includes(boardPath) && byId.get(id)?.path === boardPath))
const sitemap = read("app/sitemap.ts")
check("sitemap-includes-specialist-boards", sitemap.includes("buildSpecialistBoards") && sitemap.includes("specialistRoutes"))
const standingRoute = read("app/api/v1/standing/route.ts")
check("standing-api-includes-specialist", standingRoute.includes("specialistStanding(modelsData)") && standingRoute.includes("specialist:"))
const openapi = read("public/openapi.json")
check("openapi-describes-specialist-standing", openapi.includes("`specialist` block"))
const markdown = read("lib/markdown.ts")
check(
  "markdown-renders-specialist-boards",
  markdown.includes("specialistBoardDocument(slug)") && markdown.includes("buildSpecialistBoards()"),
)
const llms = read("app/llms.txt/route.ts")
check("llms-lists-specialist-boards", EXPECTED.every(([, , boardPath]) => llms.includes(`"${boardPath}"`)))
const mcp = read("lib/mcp.ts")
check("mcp-exposes-specialist-resources", EXPECTED.every(([, , boardPath]) => mcp.includes(`path: "${boardPath}"`)))
const leaderboard = read("data/leaderboard.ts")
check(
  "leaderboard-methodology-current-suite",
  leaderboard.includes("Intelligence Index v5.1.1") &&
    !leaderboard.includes("Intelligence Index v5.0.2") &&
    (leaderboard.match(/evaluatedAt: "2026-12-20"/g) || []).length === 3,
)

if (failures > 0) {
  console.error(`\n❌ test-specialist failed: ${failures} of ${checks} checks failed.`)
  process.exit(1)
}
console.log(`\n✔ Specialist boards verified: ${checks} checks passed.`)
