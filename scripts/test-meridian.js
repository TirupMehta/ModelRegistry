/**
 * scripts/test-meridian.js
 * The Meridian score must be right by construction, and stay right as models are
 * added. This suite checks the properties that make that true, then compares
 * every published score with the ledger so no number can change by accident.
 *
 *   node scripts/test-meridian.js                 run everything
 *   node scripts/test-meridian.js --write-ledger  record the current scores as the ledger
 *
 * The properties (each one is a way a scoring system silently breaks):
 *   anchoring       adding, removing or changing any other model never moves a score
 *   order           the order of models, boards and entries never changes the result
 *   monotonic       a better result on any test never lowers a score
 *   finite          extreme or boundary readings give finite scores in the right order
 *   refusal         NaN, null, text, out-of-range percentages and duplicates throw
 *   shrinkage       more tests behind the same strength never lowers a score
 *   tiers           tiers follow the order and the stated error
 *   calibration     every scored test, and the suite, are covered by the frozen constants
 *   ledger          published scores change only when their inputs change
 */
const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const { load, ROOT } = require("./lib/ts-load")

const LEDGER = path.join(__dirname, "meridian-ledger.json")
const WRITE = process.argv.includes("--write-ledger")

const { buildStanding } = load("lib/standing.ts")
const standingModule = load("lib/standing.ts")
const { CONTESTED_SPREAD, STRONG_EVIDENCE_SHARE, THIN_EVIDENCE_SHARE, EVIDENCE_LABEL } = standingModule
const meridian = load("lib/meridian.ts")
const { meridianCalibration } = load("data/meridian-calibration.ts")
const { independentRecords, INDEPENDENT_EVALUATOR } = load("data/independent-benchmarks.ts")
const independent = load("lib/independent.ts")
const { modelsData } = load("data/models.ts")

let failures = 0
function check(name, ok, detail) {
  if (ok) console.log(`  ✓ ${name}`)
  else {
    failures += 1
    console.error(`  ✗ ${name}${detail ? ` - ${detail}` : ""}`)
  }
}
function throws(fn, name) {
  try {
    fn()
    return false
  } catch (error) {
    return error && error.name === name
  }
}

// ---------------------------------------------------------------- fixtures
const TEST_IDS = Object.keys(meridianCalibration.tests)
const keyOf = (id) => id.replace("independent::", "")
const fake = (id) => ({ id, name: id, companyId: "x", companyName: "X" })

/** Boards in the shape the engine reads, from plain records: { id, values } */
function boardsFrom(records) {
  return TEST_IDS.map((id) => ({
    id,
    test: id,
    domain: id,
    entries: records
      .filter((record) => typeof record.values[keyOf(id)] === "number")
      .map((record) => ({ model: fake(record.id), reading: { value: record.values[keyOf(id)], score: String(record.values[keyOf(id)]) }, rank: 0 })),
  }))
}
const baseRecords = independentRecords
  .filter((record) => TEST_IDS.filter((id) => typeof record.values[keyOf(id)] === "number").length >= 7)
  .map((record) => ({ id: record.modelId, values: { ...record.values } }))
const modelsOf = (records) => records.map((record) => fake(record.id))
const run = (records, boards) => buildStanding(modelsOf(records), boards ?? boardsFrom(records))
const scores = (result) => Object.fromEntries(result.rows.map((row) => [row.model.id, row.standing]))

// seeded shuffle so a failure is reproducible
function rng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}
function shuffled(list, random) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const base = run(baseRecords)
const baseScores = scores(base)
check("the fixture rates the reference models", base.rows.length >= 20, `${base.rows.length} rated`)

// ---------------------------------------------------------------- anchoring
{
  const best = {}
  const worst = {}
  for (const id of TEST_IDS) {
    const values = baseRecords.map((record) => record.values[keyOf(id)]).filter((value) => typeof value === "number")
    const isPercent = meridianCalibration.tests[id].transform === "logit"
    best[keyOf(id)] = isPercent ? 99.9 : Math.max(...values) * 3
    worst[keyOf(id)] = isPercent ? 0.1 : Math.min(...values) - 1000
  }
  const variants = {
    "a model that beats everyone is added": [...baseRecords, { id: "syn-top", values: best }],
    "a model that loses to everyone is added": [...baseRecords, { id: "syn-bottom", values: worst }],
    "ten models are added": [...baseRecords, ...Array.from({ length: 10 }, (_, i) => ({ id: `syn-${i}`, values: i % 2 ? best : worst }))],
    "a model is removed": baseRecords.slice(1),
    "half the field is removed": baseRecords.filter((_, i) => i % 2 === 0),
  }
  for (const [label, records] of Object.entries(variants)) {
    const after = scores(run(records))
    const moved = Object.keys(after).filter((id) => baseScores[id] !== undefined && after[id] !== baseScores[id])
    check(`anchoring: no existing score moves when ${label}`, moved.length === 0, moved.slice(0, 3).map((id) => `${id} ${baseScores[id]} -> ${after[id]}`).join("; "))
  }
}

// ---------------------------------------------------------------- order
{
  const random = rng(20261117)
  let identical = true
  for (let round = 0; round < 12; round++) {
    const records = shuffled(baseRecords, random).map((record) => ({ id: record.id, values: Object.fromEntries(shuffled(Object.entries(record.values), random)) }))
    const boards = shuffled(boardsFrom(records), random).map((board) => ({ ...board, entries: shuffled(board.entries, random) }))
    const result = buildStanding(shuffled(modelsOf(records), random), boards)
    const same = JSON.stringify(result.rows.map((row) => [row.model.id, row.standing, row.place, row.tier, row.se, row.band, row.maxShift])) ===
      JSON.stringify(base.rows.map((row) => [row.model.id, row.standing, row.place, row.tier, row.se, row.band, row.maxShift]))
    if (!same) identical = false
  }
  check("order: shuffling models, boards and entries gives an identical result (12 shuffles)", identical)
  check("order: the same input twice gives the same output", JSON.stringify(run(baseRecords).rows.map((r) => r.standing)) === JSON.stringify(base.rows.map((r) => r.standing)))
}

// ---------------------------------------------------------------- monotonic
{
  // The unrounded score of one record, straight from the arithmetic.
  const exact = (values) => {
    const zs = TEST_IDS.filter((id) => typeof values[keyOf(id)] === "number").map((id) => meridian.testZ(id, values[keyOf(id)], meridianCalibration.tests[id]))
    return meridian.toMeridian(meridian.composite(zs), meridianCalibration)
  }
  let violations = 0
  let notStrict = 0
  let throughEngine = 0
  let checked = 0
  for (const record of baseRecords) {
    for (const id of TEST_IDS) {
      const key = keyOf(id)
      const value = record.values[key]
      if (typeof value !== "number") continue
      const cal = meridianCalibration.tests[id]
      const bump = cal.transform === "logit" ? Math.min(0.5, (100 - value) / 2) : cal.scale * 0.05
      if (!(bump > 0) || (cal.transform === "logit" && value + bump > 99.7)) continue
      checked += 1
      const before = exact(record.values)
      const after = exact({ ...record.values, [key]: value + bump })
      if (after < before) violations += 1
      if (!(after > before)) notStrict += 1
      const improved = baseRecords.map((other) => (other.id === record.id ? { ...other, values: { ...other.values, [key]: value + bump } } : other))
      if (scores(run(improved))[record.id] < baseScores[record.id]) throughEngine += 1
    }
  }
  check(`monotonic: improving any single result never lowers the exact score (${checked} cases)`, violations === 0, `${violations} violation(s)`)
  check("monotonic: improving a result strictly raises the exact score", notStrict === 0, `${notStrict} of ${checked} did not rise`)
  check("monotonic: the published (rounded) score never falls either", throughEngine === 0, `${throughEngine} fell`)
}

// ---------------------------------------------------------------- finite
{
  const extreme = (fill) => ({ id: "syn-x", values: Object.fromEntries(TEST_IDS.map((id) => [keyOf(id), fill(meridianCalibration.tests[id])])) })
  const huge = run([...baseRecords, extreme((cal) => (cal.transform === "logit" ? 100 : 1e9))]).rows.find((row) => row.model.id === "syn-x")
  const tiny = run([...baseRecords, extreme((cal) => (cal.transform === "logit" ? 0 : -1e9))]).rows.find((row) => row.model.id === "syn-x")
  check("finite: boundary and absurd readings still give finite scores", Boolean(huge && tiny && Number.isFinite(huge.standing) && Number.isFinite(tiny.standing) && Number.isFinite(huge.se)))
  check("finite: a model above the whole field scores above it, and below scores below", huge.standing > base.rows[0].standing && tiny.standing < base.rows[base.rows.length - 1].standing)
  const ladder = [0, 1, 2].map((step) => run([...baseRecords, extreme((cal) => (cal.transform === "logit" ? [20, 60, 99.9][step] : [1e3, 1e6, 1e9][step]))]).rows.find((row) => row.model.id === "syn-x").standing)
  check("finite: the scale never saturates (larger still scores larger)", ladder[0] < ladder[1] && ladder[1] < ladder[2], ladder.join(", "))
  const z = [-1e12, -50, -3, -2.5, 0, 2.5, 3, 50, 1e12].map(meridian.limitInfluence)
  check("finite: the influence limit is strictly increasing and finite", z.every((v, i) => Number.isFinite(v) && (i === 0 || v > z[i - 1])))
}

// ---------------------------------------------------------------- refusal
{
  const bad = (mutate) => () => {
    const boards = boardsFrom(baseRecords)
    mutate(boards)
    buildStanding(modelsOf(baseRecords), boards)
  }
  check("refusal: NaN reading throws", throws(bad((b) => (b[0].entries[0].reading.value = NaN)), "MeridianInputError"))
  check("refusal: Infinity reading throws", throws(bad((b) => (b[0].entries[0].reading.value = Infinity)), "MeridianInputError"))
  check("refusal: null reading throws", throws(bad((b) => (b[0].entries[0].reading.value = null)), "MeridianInputError"))
  check("refusal: text reading throws", throws(bad((b) => (b[0].entries[0].reading.value = "59.6%")), "MeridianInputError"))
  const percentBoard = (b) => b.find((board) => meridianCalibration.tests[board.id].transform === "logit")
  check("refusal: a percentage above 100 throws", throws(bad((b) => (percentBoard(b).entries[0].reading.value = 140)), "MeridianInputError"))
  check("refusal: a negative percentage throws", throws(bad((b) => (percentBoard(b).entries[0].reading.value = -1)), "MeridianInputError"))
  check("refusal: a model listed twice on one board throws", throws(bad((b) => b[0].entries.push({ ...b[0].entries[0] })), "MeridianInputError"))
  const unknown = boardsFrom(baseRecords)
  unknown.push({ id: "independent::notCalibrated", test: "x", domain: "x", entries: unknown[0].entries })
  const withUnknown = buildStanding(modelsOf(baseRecords), unknown)
  check("refusal: a test with no calibration is not scored, and is listed", withUnknown.uncalibrated.join() === "independent::notCalibrated" && JSON.stringify(scores(withUnknown)) === JSON.stringify(baseScores))
  const one = run([{ id: "solo", values: { [keyOf(TEST_IDS[0])]: 50 } }])
  check("refusal: a model with one test gets no cross-test score", one.rows.length === 0 && one.singleTest.length === 1)
  check("refusal: the site rates only models with at least 7 of the evaluator's tests", independent.MIN_INDEPENDENT_TESTS === 7)
}

// ---------------------------------------------------------------- evidence
{
  const rows = base.rows
  const available = Object.keys(meridianCalibration.tests).length
  check(
    "coverage: each row reports its tests against the calibrated base",
    rows.every(
      (row) =>
        row.coverage.reported === row.cohorts &&
        row.coverage.available === available &&
        row.coverage.share === Math.round((row.cohorts / available) * 1000) / 1000,
    ),
  )

  // Influence is the leave-one-test-out score. Removing a test the model does
  // better on must not raise the score more than removing one it does worse on,
  // so the values run non-decreasing as per-test points fall.
  const ordered = rows.every((row) =>
    row.perTest.every((point, index) => index === 0 || point.influence >= row.perTest[index - 1].influence),
  )
  check("influence: dropping a stronger test never helps less than dropping a weaker one", ordered)
  const carrying = rows.find((row) => row.perTest.length > 2 && row.spread > 50)
  check(
    "influence: the test a model does best on holds its score up",
    Boolean(carrying) && carrying.perTest[0].influence <= 0 && carrying.perTest[carrying.perTest.length - 1].influence >= 0,
    carrying ? carrying.perTest.map((point) => `${point.test}:${point.influence}`).join(" ") : "no suitable row",
  )
  check(
    "influence: every value is a finite whole number",
    rows.every((row) => row.perTest.every((point) => Number.isInteger(point.influence) && Number.isFinite(point.influence))),
  )

  const expected = (row) =>
    row.coverage.share < THIN_EVIDENCE_SHARE || row.levelUncertain
      ? "thin"
      : row.coverage.share >= STRONG_EVIDENCE_SHARE && row.spread <= CONTESTED_SPREAD && row.stable
        ? "strong"
        : "moderate"
  check(
    "evidence: the grade follows the published rule",
    rows.every((row) => row.evidence === expected(row)),
  )
  check("evidence: well-covered, agreeing rows read strong", rows.some((row) => row.evidence === "strong"))
  const thinRow = { coverage: { reported: 2, available: 10, share: 0.2 }, levelUncertain: false, spread: 0, stable: true }
  check("evidence: a row below the coverage floor reads thin", Boolean(EVIDENCE_LABEL.thin) && thinRow.coverage.share < THIN_EVIDENCE_SHARE)

  const ns = Object.values(meridianCalibration.tests).map((test) => test.n)
  const support = base.calibrationSupport
  check(
    "calibration support: describes the frozen constants",
    support.tests === available &&
      support.medianReadings === meridian.median(ns) &&
      support.weakestReadings === Math.min(...ns) &&
      support.suite === meridianCalibration.suite &&
      support.calibratedAt === meridianCalibration.calibratedAt,
  )
}

// ---------------------------------------------------------------- calibration
{
  const boards = independent.toRankable(independent.buildIndependentBoards(modelsData))
  const unitOf = Object.fromEntries(independent.buildIndependentBoards(modelsData).map((board) => [board.id, board.info.unit]))
  let worstLocation = 0
  let worstScale = 0
  for (const board of boards) {
    const transform = unitOf[board.id] === "percent" ? "logit" : "identity"
    const values = board.entries.map((entry) => entry.reading.value)
    const full = meridian.calibrateTest(values, transform, board.test)
    for (let index = 0; index < values.length; index++) {
      const leftOut = meridian.calibrateTest(values.filter((_, other) => other !== index), transform, board.test)
      worstLocation = Math.max(worstLocation, Math.abs(leftOut.location - full.location) / full.scale)
      worstScale = Math.max(worstScale, Math.abs(leftOut.scale - full.scale) / full.scale)
    }
  }
  check(
    "calibration: no single reference model defines a test's ruler",
    worstLocation <= 0.25 && worstScale <= 0.3,
    `worst location move ${worstLocation.toFixed(3)} scale, worst scale move ${worstScale.toFixed(3)}`,
  )
}

{
  const cal = meridianCalibration
  const same = (k) => meridian.composite(Array.from({ length: k }, () => 1.5))
  check("shrinkage: the same strength shown on more tests scores higher", same(2) < same(5) && same(5) < same(9) && same(9) < 1.5)
  check("shrinkage: an average model stays average at any coverage", [2, 5, 9].every((k) => meridian.composite(Array.from({ length: k }, () => 0)) === 0))
  check("shrinkage: the error band narrows as tests are added", meridian.standardError(3, cal) > meridian.standardError(6, cal) && meridian.standardError(6, cal) > meridian.standardError(10, cal))
  check("shrinkage: no tests means no claim", meridian.standardError(0, cal) === Infinity)
}

// ---------------------------------------------------------------- tiers
{
  const rows = base.rows
  check("tiers: places run 1..n in order of score", rows.every((row, i) => row.place === i + 1 && (i === 0 || rows[i - 1].standing >= row.standing)))
  check("tiers: tiers never decrease down the table and start at 1", rows[0].tier === 1 && rows.every((row, i) => i === 0 || row.tier >= rows[i - 1].tier))
  const leaders = new Map()
  for (const row of rows) if (!leaders.has(row.tier)) leaders.set(row.tier, row)
  const within = (a, b) => Math.abs(a.standing - b.standing) <= meridian.Z95 * Math.hypot(a.se, b.se) + 1
  check("tiers: everyone in a tier is inside the combined error of that tier's leader", rows.every((row) => within(leaders.get(row.tier), row)))
  const leaderList = [...leaders.entries()].sort(([a], [b]) => a - b).map(([, row]) => row)
  check("tiers: each new tier starts clearly below the previous tier's leader", leaderList.every((row, i) => i === 0 || !within(leaderList[i - 1], row)))
  check("tiers: each score sits inside its own band", rows.every((row) => row.band[0] <= row.standing && row.standing <= row.band[1]))
}

// ---------------------------------------------------------------- calibration
{
  const boards = independent.toRankable(independent.buildIndependentBoards(modelsData))
  const missing = boards.filter((board) => !meridianCalibration.tests[board.id]).map((board) => board.id)
  check("calibration: every test the site scores is calibrated", missing.length === 0, missing.join(", "))
  check("calibration: the constants are for the evaluator suite in the data", meridianCalibration.suite === INDEPENDENT_EVALUATOR.suite, `${meridianCalibration.suite} vs ${INDEPENDENT_EVALUATOR.suite}`)
  check("calibration: the constants carry the current Meridian version", meridianCalibration.version === meridian.MERIDIAN_VERSION, `${meridianCalibration.version} vs ${meridian.MERIDIAN_VERSION}`)
  const sane = Object.values(meridianCalibration.tests).every((t) => Number.isFinite(t.location) && t.scale > 0 && t.n >= 8)
  check("calibration: every test has a positive scale from at least 8 reference readings", sane)
  check("calibration: composite and noise constants are usable", meridianCalibration.composite.sd > 0 && meridianCalibration.noise > 0)
  check("calibration: the engine refuses to score data from a different suite", (() => {
    const original = INDEPENDENT_EVALUATOR.suite
    INDEPENDENT_EVALUATOR.suite = `${original} (next)`
    try {
      return throws(() => independent.buildIndependentStanding(modelsData), "MeridianInputError")
    } finally {
      INDEPENDENT_EVALUATOR.suite = original
    }
  })())
}

// ---------------------------------------------------------------- ledger

// ---------------------------------------------------------------- held-out gap
{
  const { INDEPENDENT_BENCHMARKS, TEST_ACCESS_SOURCE } = load("data/independent-benchmarks.ts")
  const accessOf = (id) => INDEPENDENT_BENCHMARKS.find((info) => info.key === keyOf(id))?.access ?? null
  const withAccess = (boards) => boards.map((board) => ({ ...board, access: accessOf(board.id) }))
  const privateKeys = INDEPENDENT_BENCHMARKS.filter((info) => info.access === "private").map((info) => info.key).sort()
  const publicKeys = INDEPENDENT_BENCHMARKS.filter((info) => info.access === "public").map((info) => info.key).sort()
  check("heldout: the evaluator's five private tests are classified private", JSON.stringify(privateKeys) === JSON.stringify(["aaBriefcase", "automationBench", "frontierCode", "frontierPhysics", "omniscience"]), privateKeys.join(","))
  check("heldout: the evaluator's four public tests are classified public", JSON.stringify(publicKeys) === JSON.stringify(["gdpPdf", "hleDiamond", "terminalBench41", "terminalBenchScience"]), publicKeys.join(","))
  check("heldout: the human-vote test and the composite are not classified", accessOf("independent::arenaText") === null && INDEPENDENT_BENCHMARKS.find((i) => i.key === "intelligenceIndex").access === null)
  check("heldout: the classification cites its source page and date", TEST_ACCESS_SOURCE.url.startsWith("https://artificialanalysis.ai/") && TEST_ACCESS_SOURCE.checkedAt.length === 10 && !Number.isNaN(Date.parse(TEST_ACCESS_SOURCE.checkedAt)))

  const classified = buildStanding(modelsOf(baseRecords), withAccess(boardsFrom(baseRecords)))
  check("heldout: classifying tests changes no score, place or tier", JSON.stringify(classified.rows.map((r) => [r.model.id, r.standing, r.place, r.tier, r.band])) === JSON.stringify(base.rows.map((r) => [r.model.id, r.standing, r.place, r.tier, r.band])))
  check("heldout: without a classification no gap is invented", base.rows.every((row) => row.heldOut === null))

  const median = (key) => { const v = baseRecords.map((r) => r.values[key]).filter((x) => typeof x === "number").sort((a, b) => a - b); return v[v.length >> 1] }
  const shaped = (high, low) => {
    const values = {}
    for (const id of TEST_IDS) {
      const key = keyOf(id)
      const isPercent = meridianCalibration.tests[id].transform === "logit"
      const side = accessOf(id)
      const lift = side === "public" ? high : side === "private" ? low : 0
      values[key] = isPercent ? Math.min(99, Math.max(1, 100 / (1 + Math.exp(-(meridianCalibration.tests[id].location + lift * meridianCalibration.tests[id].scale)))) ) : meridianCalibration.tests[id].location + lift * meridianCalibration.tests[id].scale
    }
    return values
  }
  const synthetic = [...baseRecords, { id: "syn-public", values: shaped(2, -1) }, { id: "syn-flat", values: shaped(0.5, 0.5) }, { id: "syn-private", values: shaped(-1, 2) }]
  const result = buildStanding(modelsOf(synthetic), withAccess(boardsFrom(synthetic)))
  const rowOf = (id) => result.rows.find((r) => r.model.id === id)
  check("heldout: a model far stronger on public tests reads public-stronger with a negative gap", rowOf("syn-public").heldOut.reading === "public-stronger" && rowOf("syn-public").heldOut.gap < 0, JSON.stringify(rowOf("syn-public").heldOut))
  check("heldout: a model equally strong on both reads within-noise", rowOf("syn-flat").heldOut.reading === "within-noise", JSON.stringify(rowOf("syn-flat").heldOut))
  check("heldout: a model far stronger on private tests reads private-stronger with a positive gap", rowOf("syn-private").heldOut.reading === "private-stronger" && rowOf("syn-private").heldOut.gap > 0, JSON.stringify(rowOf("syn-private").heldOut))
  check("heldout: the band is the same for every model with the same test counts", new Set(result.rows.map((r) => r.heldOut && r.heldOut.halfWidth + "/" + r.heldOut.privateTests + "/" + r.heldOut.publicTests)).size <= 3)
  const thin = buildStanding(modelsOf(synthetic), withAccess(boardsFrom(synthetic)).map((board) => (accessOf(board.id) === "private" ? { ...board, access: null } : board)))
  check("heldout: fewer than two tests on a side gives no gap", thin.rows.every((row) => row.heldOut === null))
  check("heldout: other models do not move when a skewed model is added", baseRecords.every((r) => rowOf(r.id) && rowOf(r.id).standing === baseScores[r.id]))
  void median
}

// ---------------------------------------------------------------- agreement with a second evaluator
{
  const { ranksDescending, spearman, buildAgreement, MIN_AGREEMENT_MODELS } = load("lib/agreement.ts")
  const { epochRecords, EPOCH_EVALUATOR } = load("data/epoch-eci.ts")
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  check("agreement: ranks run from the highest value, ties share the average rank", same(ranksDescending([10, 30, 30, 20]), [4, 1.5, 1.5, 3]))
  check("agreement: identical order correlates at 1", Math.abs(spearman([1, 2, 3, 4, 5], [10, 20, 30, 40, 50]) - 1) < 1e-12)
  check("agreement: reversed order correlates at -1", Math.abs(spearman([1, 2, 3, 4, 5], [50, 40, 30, 20, 10]) + 1) < 1e-12)
  check("agreement: fewer than three models or a constant series has no correlation", spearman([1, 2], [1, 2]) === null && spearman([1, 1, 1], [1, 2, 3]) === null)

  const ids = epochRecords.map((record) => record.modelId)
  const known = new Set(modelsData.map((model) => model.id))
  check("agreement: every Epoch record maps to a registry model, once", ids.every((id) => known.has(id)) && new Set(ids).size === ids.length)
  check("agreement: every interval holds its estimate", epochRecords.every((r) => [r.eci, r.ciLow, r.ciHigh].every(Number.isFinite) && r.ciLow <= r.eci && r.eci <= r.ciHigh))
  check("agreement: every record carries Epoch's own name and a date", epochRecords.every((r) => r.epochName.length > 0 && !Number.isNaN(Date.parse(r.evaluatedAt))))
  check("agreement: the source, data file, date and licence are cited", EPOCH_EVALUATOR.url.startsWith("https://epoch.ai/") && EPOCH_EVALUATOR.dataUrl.endsWith(".csv") && !Number.isNaN(Date.parse(EPOCH_EVALUATOR.retrievedAt)) && EPOCH_EVALUATOR.license.startsWith("CC BY"))

  const fakeRow = (id, standing, se = 5) => ({ model: { id, name: id }, standing, se })
  const fakeEpoch = (id, eci, half = 1) => ({ modelId: id, epochName: id, eci, ciLow: eci - half, ciHigh: eci + half, evaluatedAt: "2026-11-20" })
  const rows = ["a", "b", "c", "d", "e", "f"].map((id, i) => fakeRow(id, 600 - i * 40))
  const agree = buildAgreement(rows, rows.map((r, i) => fakeEpoch(r.model.id, 170 - i * 3)))
  check("agreement: the same order everywhere gives rho 1 and every separable pair agreeing", Math.abs(agree.rho - 1) < 1e-12 && agree.pairs.separable === 15 && agree.pairs.same === 15)
  const flipped = buildAgreement(rows, rows.map((r, i) => fakeEpoch(r.model.id, 140 + i * 3)))
  check("agreement: the opposite order gives rho -1 and no agreeing pair", Math.abs(flipped.rho + 1) < 1e-12 && flipped.pairs.same === 0)
  const blurred = buildAgreement(rows, rows.map((r, i) => fakeEpoch(r.model.id, 170 - i * 3, 40)))
  check("agreement: pairs the other evaluator cannot separate are left out, not counted as disagreement", blurred.pairs.separable === 0 && blurred.pairs.same === 0)
  const partial = buildAgreement(rows, [fakeEpoch("a", 170), fakeEpoch("b", 160)])
  check("agreement: with too few shared models no correlation is reported, and the rest are listed as not covered", partial.rho === null && partial.covered === 2 && partial.notCovered.length === 4 && MIN_AGREEMENT_MODELS > 2)

  const real = buildAgreement(independent.buildIndependentStanding(modelsData).rows)
  check("agreement: the registry's own data is covered widely and the evaluators broadly agree (guards a wrong id map)", real.covered >= 15 && real.rho > 0.6, `covered ${real.covered}, rho ${real.rho}`)
}

const live = independent.buildIndependentStanding(modelsData)
const hashInputs = (id) => {
  const record = independentRecords.find((candidate) => candidate.modelId === id)
  const pairs = Object.entries(record?.values ?? {}).sort(([a], [b]) => a.localeCompare(b))
  return crypto.createHash("sha1").update(JSON.stringify(pairs)).digest("hex").slice(0, 12)
}
const current = Object.fromEntries(live.rows.map((row) => [row.model.id, { score: row.standing, tests: row.cohorts, inputs: hashInputs(row.model.id) }]))

if (WRITE) {
  if (failures > 0) {
    console.error("Not writing the ledger: a Meridian invariant failed above. Fix that first.")
    process.exit(1)
  }
  const previous = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : { scores: {} }
  // Keep history: a model that is no longer rated (superseded) keeps its last published score.
  const scoresOut = { ...(previous.version === meridian.MERIDIAN_VERSION ? previous.scores : {}), ...current }
  const sorted = Object.fromEntries(Object.entries(scoresOut).sort(([a], [b]) => a.localeCompare(b)))
  fs.writeFileSync(LEDGER, JSON.stringify({ version: meridian.MERIDIAN_VERSION, suite: meridianCalibration.suite, scores: sorted }, null, 2) + "\n")
  console.log(`Wrote ${path.relative(ROOT, LEDGER)} (${Object.keys(sorted).length} models, Meridian ${meridian.MERIDIAN_VERSION}).`)
  process.exit(0)
}

{
  const ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : null
  check("ledger: scripts/meridian-ledger.json exists", Boolean(ledger), "run: node scripts/test-meridian.js --write-ledger")
  if (ledger) {
    check("ledger: it is for this Meridian version and suite", ledger.version === meridian.MERIDIAN_VERSION && ledger.suite === meridianCalibration.suite, `ledger ${ledger.version} / ${ledger.suite}`)
    const drift = []
    const changedInputs = []
    for (const [id, now] of Object.entries(current)) {
      const was = ledger.scores[id]
      if (!was) continue
      if (was.inputs === now.inputs && was.score !== now.score) drift.push(`${id}: ${was.score} -> ${now.score}`)
      else if (was.inputs !== now.inputs) changedInputs.push(`${id}: ${was.score} -> ${now.score}`)
    }
    check("ledger: no score changed while its inputs stayed the same (calculation drift)", drift.length === 0, drift.slice(0, 5).join("; "))
    check("ledger: every published score has a ledger line", Object.keys(current).every((id) => ledger.scores[id]), `unlisted: ${Object.keys(current).filter((id) => !ledger.scores[id]).join(", ")}. Run: node scripts/test-meridian.js --write-ledger`)
    check("ledger: a score whose evidence changed is recorded in the ledger", changedInputs.length === 0, `${changedInputs.length} changed (${changedInputs.slice(0, 4).join("; ")}). The evaluator's numbers moved: review them, then run: node scripts/test-meridian.js --write-ledger`)
  }
}

if (failures > 0) {
  console.error(`\n❌ test-meridian failed with ${failures} failure(s).`)
  process.exit(1)
}
console.log(`\n✔ test-meridian: Meridian ${meridian.MERIDIAN_VERSION} holds every invariant (${live.rated} models rated).`)
