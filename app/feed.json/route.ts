import { modelsData } from "@/data/models"
import { datasetRevision } from "@/data/revision"
import { conditionalDocument } from "@/lib/http-cache"
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site"
import { publicVerificationStatus } from "@/lib/verification"

export const dynamic = "force-dynamic"

// JSON Feed 1.1 (https://www.jsonfeed.org/version/1.1/) generated from the
// same dataset as /rss.xml - same items, same ordering, same revision stamp.
export async function GET(request: Request) {
  const siteUrl = SITE_URL
  const sorted = [...modelsData].sort(
    (a, b) => new Date(b.releaseDate).getTime() - new Date(a.releaseDate).getTime()
  )

  const feed = {
    version: "https://jsonfeed.org/version/1.1",
    title: `${SITE_NAME} - Frontier AI Models & Releases`,
    home_page_url: siteUrl,
    feed_url: `${siteUrl}/feed.json`,
    description: SITE_DESCRIPTION,
    _dataset_version: datasetRevision.datasetVersion,
    _dataset_revised: datasetRevision.revisedAt,
    items: sorted.map((model) => ({
      id: `${siteUrl}/models/${model.id}`,
      url: model.links.announcement || `${siteUrl}/models/${model.id}`,
      title: `${model.companyName}: ${model.name} (${model.statusBadge})`,
      content_text: `${model.highlight} | Context Window: ${model.contextWindow} | Category: ${model.categoryLabel}`,
      date_published: new Date(`${model.releaseDate}T00:00:00Z`).toISOString(),
      date_modified: new Date(`${model.lastVerifiedAt}T00:00:00Z`).toISOString(),
      ...(publicVerificationStatus(model) ? { _verification_status: publicVerificationStatus(model) } : {}),
      authors: [{ name: model.companyName }],
    })),
  }

  return conditionalDocument(request, JSON.stringify(feed, null, 2), {
    contentType: "application/feed+json; charset=utf-8",
    sMaxAge: 1800,
    staleWhileRevalidate: 86_400,
  })
}
