import { modelsData } from "@/data/models"
import { companies } from "@/data/companies"
import { datasetRevision } from "@/data/revision"
import { SITE_URL } from "@/lib/site"
import { buildOnce, conditionalDocument } from "@/lib/http-cache"
import { toPublicModel } from "@/lib/verification"

export const dynamic = "force-dynamic"

// Serialized and hashed once per isolate so ~577 KB isn't rebuilt on every request.
const snapshot = buildOnce(() => JSON.stringify(
  {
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
    models: modelsData.map(toPublicModel),
  },
  null,
  2,
))

// Versioned full-dataset snapshot for researchers. Filename carries the
// dataset version so downloads are citable and reproducible, and the response
// carries an ETag so a poller re-downloads 577 KB only when the data changed.
export async function GET(request: Request) {
  return conditionalDocument(request, snapshot(), {
    contentType: "application/json; charset=utf-8",
    headers: {
      "Content-Disposition": `attachment; filename="modelregistry-${datasetRevision.datasetVersion}.json"`,
      "Access-Control-Allow-Origin": "*",
    },
  })
}
