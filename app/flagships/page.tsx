import type { Metadata } from "next"
import Link from "next/link"
import Header from "@/components/header"
import { modelsData } from "@/data/models"
import { toListItems } from "@/lib/model-list"
import { datasetRevision } from "@/data/revision"
import { safeJsonLd } from "@/lib/utils"
import FlagshipsClient from "@/components/flagships-client"
import { withShare } from "@/lib/share"

export const metadata: Metadata = withShare({
  title: "Current flagship AI model by lab",
  description:
    "The current primary flagship foundation model for every tracked AI lab, with release dates, context windows, pricing, verification status, and primary sources.",
  alternates: { canonical: "https://modelregistry.tirup.in/flagships" },
}, { page: "/flagships" }, "/flagships")

export default function FlagshipsPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Current flagship AI model by lab",
    url: "https://modelregistry.tirup.in/flagships",
    dateModified: datasetRevision.revisedAt,
  }

  return (
    <main id="content" tabIndex={-1} className="relative min-h-screen focus:outline-none">
      <Header />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <section className="page">
        <h1 className="text-page font-display font-semibold tracking-tight text-fg-strong mb-3">
          Current flagship AI model by lab
        </h1>
        <p className="mb-5 flex items-center gap-2 text-small font-sans text-fg-muted">
          <span>Dataset revised</span>
          <time dateTime={datasetRevision.revisedAt} className="tabular-nums">{datasetRevision.revisedAt}</time>
        </p>
        <p className="text-body text-fg leading-6 sm:leading-7 mb-8 max-w-3xl">
          One row per lab: its primary general-purpose model, with the lab&apos;s newest release
          linked beneath it when a different model shipped more recently. “Flagship” never means “best” -
          it means the lab&apos;s main model. Every label requires fresh, live evidence (see{" "}
          <Link href="/methodology" className="text-accent-ink hover:underline underline-offset-2">methodology</Link>).
          Chronological view: <Link href="/timeline" className="text-accent-ink hover:underline underline-offset-2">release timeline</Link>.
        </p>
        <FlagshipsClient models={toListItems(modelsData)} />
      </section>
    </main>
  )
}
