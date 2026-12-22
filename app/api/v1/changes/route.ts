import { apiError, type ApiErrorCode } from "@/lib/api-errors"
import { modelsData } from "@/data/models"
import { datasetRevision } from "@/data/revision"
import { conditionalDocument } from "@/lib/http-cache"
import { SITE_URL } from "@/lib/site"
import { isIsoCalendarDate } from "@/lib/utils"

export const dynamic = "force-dynamic"

const DEFAULT_LIMIT = 100
const MAX_LIMIT = 500

function error(message: string, code: ApiErrorCode, hint?: string) {
  return apiError({
    status: 400,
    code,
    message,
    hint,
    details: {
      usage: "/api/v1/changes?since=2026-10-01&until=2026-10-07&model=<id>&company=<lab>&limit=100",
    },
  })
}

// Incremental sync over per-model changelog history (same source as the
// /changelog page, newest first). Agents/tools poll with ?since=<YYYY-MM-DD>
// (inclusive) instead of re-pulling the full registry, then fetch only the
// changed records via GET /api/v1/models/{id}.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const since = searchParams.get("since")
  const until = searchParams.get("until")
  const modelFilter = searchParams.get("model")
  const companyFilter = searchParams.get("company")
  const limitRaw = searchParams.get("limit")

  if (since !== null && !isIsoCalendarDate(since)) {
    return error(`Invalid 'since' date '${since}'. Expected YYYY-MM-DD.`, "invalid_date")
  }
  if (until !== null && !isIsoCalendarDate(until)) {
    return error(`Invalid 'until' date '${until}'. Expected YYYY-MM-DD.`, "invalid_date")
  }
  if (since !== null && until !== null && since > until) {
    return error(`'since' (${since}) must not be after 'until' (${until}).`, "invalid_date")
  }

  let limit = DEFAULT_LIMIT
  if (limitRaw !== null) {
    if (!/^\d+$/.test(limitRaw)) {
      return error(`Invalid 'limit' value '${limitRaw}'. Expected an integer >= 1.`, "invalid_limit")
    }
    const parsed = Number(limitRaw)
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      return error(`Invalid 'limit' value '${limitRaw}'. Expected an integer >= 1.`, "invalid_limit")
    }
    limit = Math.min(parsed, MAX_LIMIT)
  }

  const entries = modelsData.flatMap((m) =>
    m.changeLog.map((e) => ({
      date: e.date,
      summary: e.summary,
      ...(e.sources !== undefined ? { sources: e.sources } : {}),
      modelId: m.id,
      modelName: m.name,
      companyId: m.companyId,
      companyName: m.companyName,
      page: `/models/${m.id}`,
      url: `https://modelregistry.tirup.in/models/${m.id}`,
    }))
  )

  let filtered = entries
  if (since !== null) {
    filtered = filtered.filter((e) => e.date >= since)
  }
  if (until !== null) {
    filtered = filtered.filter((e) => e.date <= until)
  }
  if (modelFilter !== null) {
    const needle = modelFilter.toLowerCase()
    filtered = filtered.filter((e) => e.modelId.toLowerCase() === needle)
  }
  if (companyFilter !== null) {
    const needle = companyFilter.toLowerCase()
    filtered = filtered.filter((e) => e.companyId.toLowerCase() === needle)
  }

  // Newest first - same ordering as the /changelog page.
  filtered.sort((a, b) => b.date.localeCompare(a.date) || a.modelName.localeCompare(b.modelName))

  const total = filtered.length
  const changes = filtered.slice(0, limit)

  const body = {
    status: "success",
    total,
    returned: changes.length,
    limit,
    since,
    until,
    model: modelFilter,
    company: companyFilter,
    // Honest revision stamp: the last real data change, not the request time.
    updatedAt: datasetRevision.revisedAt,
    datasetVersion: datasetRevision.datasetVersion,
    methodology: `${SITE_URL}/methodology`,
    changelog: `${SITE_URL}/changelog`,
    changes,
  }

  return conditionalDocument(request, JSON.stringify(body), {
    contentType: "application/json; charset=utf-8",
    headers: { "Access-Control-Allow-Origin": "*" },
  })
}
