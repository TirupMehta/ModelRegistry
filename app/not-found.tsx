import type { Metadata } from "next"
import Link from "next/link"
import Header from "@/components/header"
import { RowList } from "@/components/ui"
import { modelsData } from "@/data/models"
import { formatDate } from "@/lib/utils"

// A missing page is still a page of the site: same header, same type scale,
// same plain language. It is never indexed - there is nothing here to index.
export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: true },
}

// The four places a lost visitor is most likely to have wanted.
const DESTINATIONS = [
  { href: "/", label: "Model index", detail: "Every model, with its sources" },
  { href: "/best", label: "Rankings", detail: "The best model for a task" },
  { href: "/companies", label: "Laboratories", detail: "Browse by lab" },
  { href: "/docs", label: "API & docs", detail: "Query the registry" },
]

export default function NotFound() {
  const recent = [...modelsData]
    .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))
    .slice(0, 4)

  return (
    <main id="content" tabIndex={-1} className="min-h-screen focus:outline-none">
      <Header />
      <section className="page-x pb-24 pt-6 sm:pt-8">
        {/* Title and mark on one line: the brand with one tile missing, the
            page that is not there. The 404 sits under the title, not above it,
            so nothing pushes the content down. */}
        <div className="flex items-start gap-3 sm:gap-4">
          <svg viewBox="7 7 18 18" width={34} height={34} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-muted">
            <rect x="7" y="7" width="8.5" height="8.5" rx="2.2" fill="currentColor" />
            <rect x="16.5" y="7" width="8.5" height="8.5" rx="2.2" fill="currentColor" fillOpacity="0.35" />
            <rect x="7" y="16.5" width="8.5" height="8.5" rx="2.2" fill="currentColor" fillOpacity="0.35" />
            <rect
              x="16.5"
              y="16.5"
              width="8.5"
              height="8.5"
              rx="2.2"
              fill="none"
              stroke="rgb(var(--accent-rgb))"
              strokeWidth="1.2"
              strokeDasharray="3 2.5"
            />
          </svg>
          <div className="min-w-0">
            <h1 className="max-w-[26ch] font-display text-page font-semibold tracking-tight text-fg-strong">
              This page is not in the registry.
            </h1>
          </div>
        </div>

        <p className="mt-3 max-w-[52ch] text-title leading-7 text-fg">
          The address may have moved, or a model may have been retired and renamed since the link was written.
        </p>

        {/* Plain GET form: works with no JavaScript and lands on the homepage
            index, which reads ?q= and filters as you type. */}
        <form action="/" method="get" role="search" className="mt-6 flex max-w-md items-center gap-2">
          <label htmlFor="not-found-search" className="sr-only">
            Search models or labs
          </label>
          <input
            id="not-found-search"
            type="search"
            name="q"
            placeholder="Search models or labs"
            autoComplete="off"
            spellCheck={false}
            className="h-10 w-full rounded-lg border border-[var(--field-edge)] bg-[var(--surface-field)] px-3 text-small text-fg-strong placeholder:text-fg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/30"
          />
          <button
            type="submit"
            className="ink-solid inline-flex h-10 shrink-0 cursor-pointer items-center rounded-lg px-4 text-small font-medium transition-colors hover:bg-accent"
          >
            Search
          </button>
        </form>

        <nav aria-label="Suggested pages" className="mt-8 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {DESTINATIONS.map((item) => (
            <Link key={item.href} href={item.href} className="tile-link group flex flex-col gap-0.5 px-3.5 py-3">
              <span className="text-body font-semibold text-fg-strong transition-colors group-hover:text-accent-ink">
                {item.label}
              </span>
              <span className="text-small text-fg-muted">{item.detail}</span>
            </Link>
          ))}
        </nav>

        <section aria-labelledby="recent-heading" className="mt-8">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="recent-heading" className="font-display text-heading font-semibold tracking-tight text-fg-strong">
              Recently released
            </h2>
            <Link href="/" className="shrink-0 text-small font-medium text-accent-ink underline-offset-4 hover:underline">
              See all
            </Link>
          </div>
          <RowList className="mt-3">
            {recent.map((model) => (
              <li key={model.id}>
                <Link
                  href={`/models/${model.id}`}
                  className="flex items-baseline gap-3 py-3 text-small transition-colors hover:text-accent-ink"
                >
                  <span className="truncate font-medium text-fg-strong">{model.name}</span>
                  <span className="truncate text-fg-muted">{model.companyName}</span>
                  <time dateTime={model.releaseDate} className="ml-auto shrink-0 tabular-nums text-fg-muted">
                    {formatDate(model.releaseDate)}
                  </time>
                </Link>
              </li>
            ))}
          </RowList>
        </section>
      </section>
    </main>
  )
}
