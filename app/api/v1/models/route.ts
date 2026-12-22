import { modelsData } from "@/data/models"
import { companies } from "@/data/companies"
import { datasetRevision } from "@/data/revision"
import { toPublicModel } from "@/lib/verification"
import { verifiedFacts } from "@/lib/verified-facts"
import { buildOnce, conditionalDocument } from "@/lib/http-cache"
import { SITE_URL } from "@/lib/site"

export const dynamic = "force-dynamic"

interface Filters {
  company: string | null
  category: string | null
  openWeights: string | null
  flagshipOnly: string | null
  latestOnly: string | null
}

function serialize({ company, category, openWeights, flagshipOnly, latestOnly }: Filters): string {
  let filtered = [...modelsData]

  if (company) {
    filtered = filtered.filter(
      (m) => m.companyId.toLowerCase() === company.toLowerCase()
    )
  }

  if (category) {
    filtered = filtered.filter(
      (m) => m.category.toLowerCase() === category.toLowerCase()
    )
  }

  if (openWeights === "true") {
    filtered = filtered.filter((m) => m.openWeights)
  } else if (openWeights === "false") {
    filtered = filtered.filter((m) => !m.openWeights)
  }

  if (flagshipOnly === "true") {
    filtered = filtered.filter((m) => m.isCompanyFlagship)
  }

  if (latestOnly === "true") {
    filtered = filtered.filter((m) => m.isLatestCheckpoint)
  }

  const body = {
    status: "success",
    total: filtered.length,
    // Honest revision stamp: the last real data change, not the request time.
    // See data/revision.ts (scripts/write-revision.js) and /methodology.
    updatedAt: datasetRevision.revisedAt,
    datasetVersion: datasetRevision.datasetVersion,
    methodology: `${SITE_URL}/methodology`,
    metadata: {
      registry: "ModelRegistry",
      documentation: SITE_URL,
      docs: `${SITE_URL}/docs`,
      license: "Open Data / MIT",
      revisionPolicy:
        "Stable kebab-case record IDs. Additive fields only within v1. Breaking changes ship as v2. Dataset revisions are dated; see /changelog.",
      description: "Open frontier AI model registry tracking primary flagships and research checkpoints across all premier labs.",
    },
    companies: Object.values(companies).map((c) => {
      const flagship = modelsData.find((m) => m.companyId === c.id && m.isCompanyFlagship)
      const checkpoint = modelsData.find((m) => m.companyId === c.id && m.isLatestCheckpoint && !m.isCompanyFlagship)
      return {
        id: c.id,
        name: c.name,
        page: `/companies/${c.id}`,
        latestFlagship: flagship?.name || "",
        latestCheckpoint: checkpoint?.name || "",
      }
    }),
    // Additive within v1: verified Phase 2 facts appear only where they exist,
    // in the exact shape /schema/model-v1.json declares. Nothing is nulled out.
    models: filtered.map((model) => ({ ...toPublicModel(model), ...verifiedFacts(model.id) })),
  }

  return JSON.stringify(body)
}

// Only the unfiltered list is kept: filter values are caller-chosen, so caching
// them would let anyone grow the isolate's memory.
const fullList = buildOnce(() =>
  serialize({ company: null, category: null, openWeights: null, flagshipOnly: null, latestOnly: null }),
)

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const filters: Filters = {
    company: searchParams.get("company"),
    category: searchParams.get("category"),
    openWeights: searchParams.get("openWeights"),
    flagshipOnly: searchParams.get("flagshipOnly"),
    latestOnly: searchParams.get("latestOnly"),
  }
  const unfiltered = Object.values(filters).every((value) => !value)

  return conditionalDocument(request, unfiltered ? fullList() : serialize(filters), {
    contentType: "application/json; charset=utf-8",
    headers: { "Access-Control-Allow-Origin": "*" },
  })
}
