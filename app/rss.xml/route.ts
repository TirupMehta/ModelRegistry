import { modelsData } from "@/data/models"
import { datasetRevision } from "@/data/revision"
import { conditionalDocument } from "@/lib/http-cache"
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site"

export const dynamic = "force-dynamic"

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

function escapeCdata(value: string): string {
  return value.replace(/]]>/g, "]]]]><![CDATA[>")
}

export async function GET(request: Request) {
  const siteUrl = SITE_URL
  const sorted = [...modelsData].sort(
    (a, b) => new Date(b.releaseDate).getTime() - new Date(a.releaseDate).getTime()
  )

  const itemsXml = sorted
    .map((model) => {
      const pubDate = new Date(`${model.releaseDate}T00:00:00Z`).toUTCString()
      const link = model.links.announcement || `${siteUrl}/models/${model.id}`
      const title = `${model.companyName}: ${model.name} (${model.statusBadge})`
      const description = `${model.highlight} | Context Window: ${model.contextWindow} | Category: ${model.categoryLabel}`

      return `
    <item>
      <title><![CDATA[${escapeCdata(title)}]]></title>
      <link>${escapeXml(link)}</link>
      <guid>${escapeXml(`${siteUrl}/models/${model.id}`)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description><![CDATA[${escapeCdata(description)}]]></description>
    </item>`
    })
    .join("")

  const lastBuildDate = new Date(`${datasetRevision.revisedAt}T00:00:00Z`).toUTCString()
  const rssFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(`${SITE_NAME} - Frontier AI Models & Releases`)}</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>${escapeXml(SITE_DESCRIPTION)}</description>
    <language>en-us</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${escapeXml(`${siteUrl}/rss.xml`)}" rel="self" type="application/rss+xml"/>
    ${itemsXml}
  </channel>
</rss>`

  return conditionalDocument(request, rssFeed, {
    contentType: "application/rss+xml; charset=utf-8",
    sMaxAge: 1800,
    staleWhileRevalidate: 86_400,
  })
}
