import type { Metadata } from "next"
import Header from "@/components/header"
import AnalyticsDashboard from "@/components/analytics/analytics-dashboard"
import { SITE, breadcrumbList } from "@/lib/seo"
import { withShare } from "@/lib/share"
import { safeJsonLd } from "@/lib/utils"

/**
 * Public site analytics.
 *
 * The page shell is static. Figures load from /api/analytics, which reads
 * aggregate counts from PostHog on the server with a personal API key that
 * never enters the browser. With no reader key configured the dashboard shows
 * a composed offline state and no figures; nothing here is invented.
 */
export const metadata: Metadata = withShare(
  {
    title: "Site analytics",
    description:
      "Aggregate traffic to ModelRegistry, read from PostHog: visitors, page views, the pages people open, referrers and explicit product events. Cached for thirty minutes; no profiles, cookies or session recording.",
    alternates: { canonical: `${SITE}/analytics` },
    openGraph: {
      title: "Site analytics at ModelRegistry",
      description:
        "Aggregate visitors, page views, referrers and product events, without profiles or session recording.",
      url: `${SITE}/analytics`,
      siteName: "ModelRegistry",
      type: "website",
    },
  },
  { page: "/analytics" },
  "/analytics"
)

export default function AnalyticsPage() {
  const jsonLd = breadcrumbList([
    { name: "Ledger", path: "/" },
    { name: "Analytics", path: "/analytics" },
  ])

  return (
    <main id="content" tabIndex={-1} className="relative min-h-screen focus:outline-none">
      <Header />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <AnalyticsDashboard />
    </main>
  )
}
