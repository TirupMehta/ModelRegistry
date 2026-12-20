import { NextResponse } from "next/server"
import { createHash } from "crypto"
import { modelsData } from "@/data/models"
import { datasetRevision } from "@/data/revision"
import { CONTESTED_SPREAD, CORROBORATED_SPREAD, MIN_TESTS_FOR_STANDING, MIN_TESTS_PER_ACCESS, STABILITY_TOLERANCE, STANDING_VERSION, STRONG_EVIDENCE_SHARE, THIN_EVIDENCE_SHARE, TIER_MARGIN } from "@/lib/standing"
import { PRIOR_TESTS, SOFT_LIMIT } from "@/lib/meridian"
import { meridianCalibration } from "@/data/meridian-calibration"
import { INDEPENDENT_EVALUATOR, buildIndependentStanding } from "@/lib/independent"
import { INDEPENDENT_BENCHMARKS, TEST_ACCESS_SOURCE, ARENA_EVALUATOR } from "@/data/independent-benchmarks"
import { EPOCH_EVALUATOR } from "@/data/epoch-eci"
import { buildAgreement } from "@/lib/agreement"
import { splitLineup } from "@/lib/currency"
import { leaderboardStats, LEADERBOARD_VERSION, MIN_COHORT_SIZE } from "@/lib/leaderboards"
import { specialistStanding } from "@/lib/specialist"
import { SITE_URL } from "@/lib/site"

export const dynamic = "force-dynamic"

/**
 * The ModelRegistry Score as machine-readable data. The calibration constants are
 * published in full, so every score here can be recomputed from the evaluator's
 * own readings without trusting this endpoint.
 *
 * The HTML page (/score) and the Markdown view (/api/markdown/score) are the
 * readable versions of this. This endpoint exists so an agent or a third party
 * can cite, reproduce or diff the standing without scraping HTML, which is the
 * only way the numbers can be checked against the method.
 *
 * Versioned: STANDING_VERSION changes when the scale, the calibration, the
 * weighting, the refusal rule or the audit changes. Dataset revision changes when the data changes. A consumer
 * can pin both and know exactly which standing it received.
 */
export async function GET(request: Request) {
  const standing = buildIndependentStanding(modelsData)
  const lineup = splitLineup(modelsData)
  const { tests } = leaderboardStats(modelsData, { currentOnly: true })

  const agreement = buildAgreement(standing.rows)

  const body = {
    status: "success",
    standingVersion: STANDING_VERSION,
    meridianVersion: STANDING_VERSION,
    leaderboardVersion: LEADERBOARD_VERSION,
    updatedAt: datasetRevision.revisedAt,
    datasetVersion: datasetRevision.datasetVersion,
    source: {
      html: `${SITE_URL}/score`,
      markdown: `${SITE_URL}/api/markdown/score`,
      method: `${SITE_URL}/methodology`,
    },
    basis: {
      evaluator: INDEPENDENT_EVALUATOR.name,
      suite: INDEPENDENT_EVALUATOR.suite,
      retrievedAt: INDEPENDENT_EVALUATOR.retrievedAt,
      method: INDEPENDENT_EVALUATOR.method,
      laboratoryReportedScoresIncluded: false,
      arena: {
        name: ARENA_EVALUATOR.name,
        source: ARENA_EVALUATOR.url,
        asOf: ARENA_EVALUATOR.asOf,
        note: "Human-preference board, refreshed by hand because the site blocks automated reads. The date is the board's own.",
      },
      testAccess: {
        source: TEST_ACCESS_SOURCE.url,
        checkedAt: TEST_ACCESS_SOURCE.checkedAt,
        private: INDEPENDENT_BENCHMARKS.filter((b) => b.access === "private").map((b) => b.label),
        public: INDEPENDENT_BENCHMARKS.filter((b) => b.access === "public").map((b) => b.label),
      },
    },
    scale: {
      name: "ModelRegistry Score",
      referenceAverage: 500,
      pointsPerReferenceStandardDeviation: 100,
      ceiling: null,
      note: "Scores are measured against a frozen reference, so adding, removing or superseding any other model never changes a score.",
    },
    rules: {
      minTestsForStanding: MIN_TESTS_FOR_STANDING,
      minCohortSize: MIN_COHORT_SIZE,
      corroborationSpread: CORROBORATED_SPREAD,
      contestedSpread: CONTESTED_SPREAD,
      stabilityTolerance: STABILITY_TOLERANCE,
      transform: "percentage tests on a logit scale (readings kept 0.25 points inside 0 and 100); index, Elo and net tests as printed",
      standardise: "z = (reading - location) / scale, with the frozen median and 1.4826 x MAD of the reference field",
      influenceLimit: `z is linear to ${SOFT_LIMIT}, then ${SOFT_LIMIT} + ln(1 + |z| - ${SOFT_LIMIT}); never clipped`,
      combine: `sum of per-test z / (tests + ${PRIOR_TESTS}), equal weight per test`,
      place: "score = 500 + 100 x (composite - mean) / sd, with the frozen reference mean and sd",
      band: "95% band from the pooled disagreement between a model's own tests: 1.96 x noise x sqrt(tests) / (tests + prior) on the same scale",
      influence: "leave-one-test-out influence: the score without a test minus the score with it; positive means the test drags the score down",
      evidence: `plain reading of the evidence behind a row: strong when at least ${STRONG_EVIDENCE_SHARE * 100}% of calibrated tests are reported, no supporting test rests on a thin calibration, the tests are not contested and the row is stable; thin below ${THIN_EVIDENCE_SHARE * 100}% coverage or with a thin calibration; moderate otherwise`,
      tiers: `a row joins the tier of the row above unless its gap to the tier leader exceeds 1.96 x the combined standard error plus ${TIER_MARGIN} point (the published rounding)`,
      audit: "leave one test out; test dependent when the model moves more than 2 places",
      heldOutGap: `mean limited z on private tests minus mean on public tests, in score points; 95% half-width 1.96 x noise x sqrt(1/private + 1/public); computed only with at least ${MIN_TESTS_PER_ACCESS} tests on each side; reading is within-noise unless the gap exceeds its half-width`,
    },
    calibration: meridianCalibration,
    secondEvaluator: {
      name: EPOCH_EVALUATOR.name,
      index: EPOCH_EVALUATOR.index,
      source: EPOCH_EVALUATOR.url,
      data: EPOCH_EVALUATOR.dataUrl,
      retrievedAt: EPOCH_EVALUATOR.retrievedAt,
      license: EPOCH_EVALUATOR.license,
      usedInScore: false,
      note: EPOCH_EVALUATOR.method,
      covered: agreement.covered,
      ratedModels: agreement.rated,
      rankCorrelation: agreement.rho,
      pairs: { separable: agreement.pairs.separable, orderedTheSame: agreement.pairs.same },
      notCovered: agreement.notCovered.map((row) => row.model.id),
      rows: agreement.rows.map((item) => ({
        id: item.row.model.id,
        standing: item.row.standing,
        eci: item.epoch.eci,
        eciInterval95: [item.epoch.ciLow, item.epoch.ciHigh],
        ourRank: item.ourRank,
        epochRank: item.epochRank,
      })),
    },
    betweenTest: {
      sd: standing.betweenTestSd,
      pooledVariance: standing.betweenTest,
      observations: standing.observations,
      ratedModels: standing.rated,
      rankedModels: standing.ranked,
      worstShift: standing.worstShift,
      meanCoverage: standing.meanCoverage,
    },
    calibrationSupport: standing.calibrationSupport,
    cohorts: standing.cohorts.map((cohort) => ({
      id: cohort.id,
      test: cohort.test,
      domain: cohort.domain,
      size: cohort.size,
      spread: cohort.spread,
      anchors: cohort.anchors,
      weaklyLinked: cohort.weaklyLinked,
      saturated: cohort.saturated,
    })),
    rows: standing.rows.map((row) => ({
      place: row.place,
      tier: row.tier,
      auditable: row.auditable,
      model: row.model.name,
      id: row.model.id,
      laboratory: row.model.companyName,
      standing: row.standing,
      meridian: row.standing,
      standardError: row.se,
      band95: row.band,
      perTest: row.perTest,
      cohorts: row.cohorts,
      spread: Math.round(row.spread),
      agreement: row.agreement,
      levelUncertain: row.levelUncertain,
      stable: row.stable,
      maxShift: row.maxShift,
      unanimous: row.unanimous,
      heldOut: row.heldOut,
      coverage: row.coverage,
      evidence: row.evidence,
      tests: row.tests,
    })),
    singleTest: standing.singleTest.map((row) => ({
      model: row.model.name,
      id: row.model.id,
      laboratory: row.model.companyName,
      test: row.test,
      rank: row.rank,
      of: row.of,
      score: row.score,
      leading: row.leading,
    })),
    specialist: specialistStanding(modelsData),
    superseded: lineup.superseded.map(({ model, successor }) => ({
      model: model.name,
      id: model.id,
      laboratory: model.companyName,
      released: model.releaseDate,
      supersededBy: successor ? successor.id : null,
      successor: successor ? successor.name : null,
    })),
    tests,
  }

  const etag = `"${createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 16)}"`
  const headers = new Headers({
    "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    "Access-Control-Allow-Origin": "*",
    ETag: etag,
    "Last-Modified": new Date(`${datasetRevision.revisedAt}T00:00:00Z`).toUTCString(),
  })
  const ifNoneMatch = (request.headers.get("if-none-match") ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean)
  if (ifNoneMatch.some((token) => token === etag || token === "*")) {
    return new Response(null, { status: 304, headers })
  }

  return NextResponse.json(body, { headers })
}