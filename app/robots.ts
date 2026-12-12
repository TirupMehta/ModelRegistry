import type { MetadataRoute } from "next"
import { modelsData } from "@/data/models"
import { compareSlug, publishedComparisons } from "@/lib/seo"
import { SITE_URL } from "@/lib/site"

/**
 * Crawl policy.
 *
 * Content pages are open to search engines and answer engines, with no crawl
 * delay. Machine endpoints repeat what the pages already say and are closed,
 * because every hit is a render against a small monthly request budget.
 *
 * /compare/ is the exception that needs two rules. The picker can address every
 * cross-lab pair - roughly 3,200 URLs from ~80 models - and a crawler that walks
 * them costs one render each. Only the handful in publishedComparisons() are
 * advertised in the sitemap and allowed to be indexed, so the whole space is
 * disallowed and each published slug is allowed back explicitly. Robots matching
 * uses the longest path, so `Allow: /compare/<published>` wins over
 * `Disallow: /compare/`; everything else stays unreachable to a crawler.
 *
 * Keeping this generated rather than a static public/robots.txt means the allow
 * list cannot drift from the sitemap: both read publishedComparisons().
 */
export default function robots(): MetadataRoute.Robots {
  const published = publishedComparisons(modelsData).map(
    ({ a, b }) => `/compare/${compareSlug(a.id, b.id)}`,
  )

  return {
    rules: [
      {
        userAgent: "*",
        // /api/og is the share-card image every page names in og:image and
        // twitter:image. X, LinkedIn and Slack read robots.txt before fetching
        // it, so `Disallow: /api/` alone leaves every link preview without an
        // image. The longest matching rule wins, so this beats the /api/ block.
        allow: ["/", "/api/og", ...published],
        disallow: ["/api/", "/data/", "/ingest/", "/compare/"],
      },
      {
        // Meta's indexer rendered ~118 pages 50-215 times in two hours on
        // 2026-11-28 and took 70% of the account's daily edge requests. It stays
        // out until it crawls at a rate the project can carry. Link previews use
        // facebookexternalhit, which this block does not touch.
        userAgent: "meta-webindexer",
        disallow: "/",
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
