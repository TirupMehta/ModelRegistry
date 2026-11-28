import { modelsData } from "@/data/models"
import { companies } from "@/data/companies"
import { datasetRevision } from "@/data/revision"
import { SITE_URL } from "@/lib/site"
import { conditionalDocument } from "@/lib/http-cache"

export const dynamic = "force-dynamic"

// Versioned full-dataset snapshot for researchers. Filename carries the
// dataset version so downloads are citable and reproducible, and the response
// carries an ETag so a poller re-downloads 577 KB only when the data changed.
export async function GET(request: Request) {
  const body = {
    dataset: "ModelRegistry",
    datasetVersion: datasetRevision.datasetVersion,
    revisedAt: datasetRevision.revisedAt,
    license: "MIT (Open Data)",
    methodology: `${SITE_URL}/methodology`,
    changelog: `${SITE_URL}/changelog`,
    counts: {
      models: modelsData.length,
      companies: Object.keys(companies).length,
    },
    companies: Object.values(companies),
    models: modelsData,
  }

  return conditionalDocument(request, JSON.stringify(body, null, 2), {
    contentType: "application/json; charset=utf-8",
    variant: "snapshot",
    headers: {
      "Content-Disposition": `attachment; filename="modelregistry-${datasetRevision.datasetVersion}.json"`,
      "Access-Control-Allow-Origin": "*",
    },
  })
}
