import { apiError } from "@/lib/api-errors"
import { modelsData } from "@/data/models"
import { datasetRevision } from "@/data/revision"
import { resolveCompanyFallback } from "@/lib/model-fallback"
import { verifiedFacts } from "@/lib/verified-facts"
import { toPublicModel } from "@/lib/verification"
import { conditionalDocument } from "@/lib/http-cache"
import { SITE_URL } from "@/lib/site"
import { safeDecodeURIComponent } from "@/lib/utils"

export const dynamic = "force-dynamic"

interface RouteContext {
  params: Promise<{ id: string }>
}

// Single-record fetch so agents/tools can poll one model without pulling
// the full ~168KB registry. IDs are stable kebab-case (case-insensitive on
// read). Unknown ids return a JSON 404 - never a redirect - with a lab
// flagship suggestion when the slug unambiguously belongs to one lab (same
// resolver as the /models/[id] page fallback).
export async function GET(request: Request, { params }: RouteContext) {
  const { id: rawId } = await params
  const decoded = safeDecodeURIComponent(rawId ?? "")
  if (decoded === null) {
    return apiError({
      status: 400,
      code: "bad_request",
      message: "Model id contains invalid percent-encoding.",
      hint: "Fetch /api/v1/models to list every valid id.",
    })
  }
  const id = decoded.trim()

  if (!id) {
    return apiError({
      status: 400,
      code: "bad_request",
      message: "Model id is required.",
      hint: "Fetch /api/v1/models to list every valid id.",
    })
  }

  const model = modelsData.find((m) => m.id.toLowerCase() === id.toLowerCase())

  if (!model) {
    const fallback = resolveCompanyFallback(id, modelsData)
    return apiError({
      status: 404,
      code: "model_not_found",
      message: `Model '${id}' not found.`,
      hint: "List known ids via GET /api/v1/models (or ?company=<lab> to narrow).",
      details: {
        id,
        ...(fallback
          ? {
              suggestion: fallback.id,
              suggestionPage: `/models/${fallback.id}`,
              suggestionUrl: `https://modelregistry.tirup.in/models/${fallback.id}`,
            }
          : {}),
      },
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
      },
    })
  }

  const body = {
    status: "success",
    // Honest revision stamp: the last real data change, not the request time.
    updatedAt: datasetRevision.revisedAt,
    datasetVersion: datasetRevision.datasetVersion,
    methodology: `${SITE_URL}/methodology`,
    page: `/models/${model.id}`,
    url: `${SITE_URL}/models/${model.id}`,
    model: { ...toPublicModel(model), ...verifiedFacts(model.id) },
  }

  return conditionalDocument(request, JSON.stringify(body), {
    contentType: "application/json; charset=utf-8",
    headers: { "Access-Control-Allow-Origin": "*" },
  })
}
