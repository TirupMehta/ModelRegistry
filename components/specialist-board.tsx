import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import Header from "@/components/header"
import AnalyticsEvent from "@/components/analytics-event"
import RankingsSwitcher from "@/components/rankings-switcher"
import { Disclosure, PageHeader } from "@/components/ui"
import { datasetRevision } from "@/data/revision"
import { SITE, breadcrumbList, faqPage, itemList } from "@/lib/seo"
import {
  buildSpecialistBoards,
  specialistCell,
  specialistLeadValue,
  type SpecialistBoard,
} from "@/lib/specialist"
import { safeJsonLd } from "@/lib/utils"

const monthYear = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })

function leadSentence(board: SpecialistBoard): string {
  const leader = board.entries[0]
  if (!leader) return `No current model has a published reading on ${board.measure} yet.`
  return `${leader.model.name} leads with ${specialistLeadValue(board)} on ${board.measure} among ${board.entries.length} current models with a published reading in this registry.`
}

export function specialistBoardMeta(board: SpecialistBoard): Metadata {
  const leader = board.entries[0]
  const title = leader
    ? `${board.shortTitle} (${monthYear(datasetRevision.revisedAt)}): ${leader.model.name} leads`
    : board.shortTitle
  const description = `${leadSentence(board)} Independent results, not lab claims. Updated ${datasetRevision.revisedAt}.`
  const url = `${SITE}${board.path}`
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: "ModelRegistry",
      type: "article",
      modifiedTime: `${datasetRevision.revisedAt}T00:00:00Z`,
    },
    twitter: { card: "summary_large_image", title, description },
  }
}

export default function SpecialistBoardPage({ board }: { board: SpecialistBoard }) {
  const leader = board.entries[0]
  const answer = leadSentence(board)
  const others = buildSpecialistBoards().filter((candidate) => candidate.id !== board.id)
  const pageTitle = board.shortTitle
  const url = `${SITE}${board.path}`

  const faq = [
    { q: board.question, a: answer },
    {
      q: `How is the ${board.shortTitle.toLowerCase()} ranking decided?`,
      a: `Ranked by ${board.measure}. The values were read from the ${board.sourceName} on ${board.retrievedAt}. Only current models tracked by this registry with a printed reading appear. ${board.caveat}`,
    },
  ]

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#page`,
    url,
    name: board.title,
    description: answer,
    dateModified: `${datasetRevision.revisedAt}T00:00:00Z`,
    inLanguage: "en",
    isPartOf: { "@id": `${SITE}/#website` },
    mainEntity: itemList({
      name: `${board.title}: ranked by ${board.measure}`,
      path: board.path,
      description: answer,
      models: board.entries.map((entry) => entry.model),
      order: "https://schema.org/ItemListOrderDescending",
    }),
    speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "#answer"] },
  }

  return (
    <main id="content" tabIndex={-1} className="relative min-h-screen focus:outline-none">
      <Header />
      <AnalyticsEvent
        event="best_viewed"
        properties={{ task: board.slug, leader: leader ? leader.model.id : "none" }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqPage(faq)) }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbList([
              { name: "Ledger", path: "/" },
              { name: "Best by task", path: "/best" },
              { name: pageTitle, path: board.path },
            ]),
          ),
        }}
      />

      <section className="page">
        <nav aria-label="Breadcrumb" className="mb-7 flex items-center gap-2.5 text-small leading-relaxed text-fg-muted">
          <Link href="/best" className="inline-flex items-center gap-1 transition-colors duration-150 hover:text-accent-ink">
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Best by task</span>
          </Link>
          <span>/</span>
          <span className="font-medium text-accent-ink">{pageTitle}</span>
        </nav>

        <RankingsSwitcher current={board.path} />

        <PageHeader
          title={leader ? `${board.title}: ${leader.model.name}` : board.title}
          meta={
            <>
              Updated <time dateTime={datasetRevision.revisedAt}>{datasetRevision.revisedAt}</time> · {board.entries.length} current models with a published reading
            </>
          }
          className="mb-6"
        />

        <p id="answer" className="mb-4 max-w-2xl text-title leading-7 text-fg-strong">
          {answer}
        </p>
        <p className="mb-8 max-w-2xl text-body leading-6 text-fg-muted">{board.lead}</p>

        <div className="mb-3 overflow-x-auto rounded-xl border border-black/10 dark:border-white/[0.08]">
          <table className="w-full min-w-[760px] text-body">
            <thead>
              <tr className="rule-b text-caption font-sans text-fg-muted">
                <th scope="col" className="w-10 px-4 py-3 text-left font-medium">#</th>
                <th scope="col" className="px-3 py-3 text-left font-medium">Model</th>
                {board.columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={`px-3 py-3 font-medium ${column.align === "right" ? "text-right" : "text-left"}`}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {board.entries.map((entry) => (
                <tr key={entry.model.id} className="border-b border-black/5 last:border-0 dark:border-white/[0.05]">
                  <td className="px-4 py-2.5 text-small font-sans tabular-nums text-fg-muted">{entry.fieldRank}</td>
                  <td className="min-w-0 px-3 py-2.5">
                    <Link
                      href={`/models/${entry.model.id}`}
                      className="block truncate font-medium tracking-tight text-fg-strong hover:text-accent-ink"
                    >
                      {entry.model.name}
                    </Link>
                    <span className="block text-caption font-sans text-fg-muted">{entry.model.companyName}</span>
                  </td>
                  {board.columns.map((column) => (
                    <td
                      key={column.key}
                      className={`whitespace-nowrap px-3 py-2.5 font-sans tabular-nums text-fg-strong ${
                        column.align === "right" ? "text-right" : "text-left"
                      }`}
                    >
                      {specialistCell(entry, column)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mb-8 text-small leading-6 text-fg-muted">
          Place counts only the models tracked here. {board.caveat}
        </p>

        <Disclosure summary="Source, method and evaluator notes" className="mb-4">
          <p>
            Source:{" "}
            <a
              href={board.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-ink underline-offset-4 hover:underline"
            >
              {board.sourceName}
            </a>
            , read {board.retrievedAt}. Values are copied as the evaluator prints them; ModelRegistry does not reproduce the benchmark.
          </p>
          <ul className="mt-3 space-y-1.5">
            {board.entries.map((entry) => (
              <li key={entry.model.id}>
                <Link
                  href={`/models/${entry.model.id}`}
                  className="font-medium text-fg-strong underline-offset-2 hover:underline"
                >
                  {entry.model.name}
                </Link>
                : {entry.sourceNote} As printed: {entry.displayValue}.
              </li>
            ))}
          </ul>
        </Disclosure>

        <Disclosure summary="Common questions" className="mb-10">
          <div className="space-y-4">
            {faq.map((item) => (
              <div key={item.q}>
                <h2 className="font-medium text-fg-strong">{item.q}</h2>
                <p className="mt-1">{item.a}</p>
              </div>
            ))}
          </div>
        </Disclosure>

        <section aria-labelledby="other-specialist-boards">
          <h2
            id="other-specialist-boards"
            className="mb-3 font-display text-heading font-semibold tracking-tight text-fg-strong"
          >
            Other specialist boards
          </h2>
          <ul className="mb-4 grid gap-2 sm:grid-cols-3">
            {others.map((other) => {
              const top = other.entries[0]
              return (
                <li key={other.id}>
                  <Link
                    href={other.path}
                    className="tile-link flex items-baseline justify-between gap-3 px-3.5 py-2.5 text-body"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-fg-strong">{other.shortTitle}</span>
                      {top && <span className="block truncate text-small text-fg-muted">{top.model.name}</span>}
                    </span>
                    <span className="shrink-0 text-small tabular-nums text-fg-muted">
                      {specialistLeadValue(other)}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
          <p className="text-small text-fg-muted">
            <Link href="/best" className="text-accent-ink underline-offset-4 hover:underline">
              All best-by-task answers
            </Link>{" "}
            and{" "}
            <Link href="/score" className="text-accent-ink underline-offset-4 hover:underline">
              the cross-test ModelRegistry Score
            </Link>
            .
          </p>
        </section>
      </section>
    </main>
  )
}
