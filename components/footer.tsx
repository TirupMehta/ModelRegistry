/* eslint-disable @next/next/no-html-link-for-pages */
import Link from "next/link"
import { modelsData } from "@/data/models"
import { datasetRevision } from "@/data/revision"
import { formatDate } from "@/lib/utils"
import FeedbackToggle from "@/components/feedback-toggle"
import { ArrowUpRight } from "lucide-react"

export default function Footer() {
  const currentYear = new Date().getFullYear()
  const revisedLabel = formatDate(datasetRevision.revisedAt)

  const linkClass = "text-fg-muted hover:text-accent-ink transition-colors duration-150"

  return (
    <footer className="mt-auto rule-t bg-white/45 dark:bg-white/[0.015]">
      <div className="page-x pt-8 sm:pt-11 pb-6">
        <div className="flex flex-col sm:grid sm:grid-cols-[1.5fr_1.2fr_1fr_1fr] sm:items-start sm:gap-x-6 sm:gap-y-8 pb-6 sm:pb-9 text-left lg:grid-cols-[1.8fr_1.2fr_1fr_1fr]">
          <div className="border-b border-black/[0.07] pb-5 dark:border-white/[0.07] sm:border-0 sm:pb-0">
            <Link href="/" className="inline-flex items-center gap-2 text-heading sm:text-title lg:text-heading font-display font-semibold text-fg-strong transition-colors">
              <svg viewBox="7 7 18 18" width={25} height={25} aria-hidden="true" className="shrink-0 text-fg-strong">
                <rect x="7" y="7" width="8.5" height="8.5" rx="2.2" fill="currentColor" />
                <rect x="16.5" y="7" width="8.5" height="8.5" rx="2.2" fill="currentColor" fillOpacity="0.45" />
                <rect x="7" y="16.5" width="8.5" height="8.5" rx="2.2" fill="currentColor" fillOpacity="0.45" />
                <rect x="16.5" y="16.5" width="8.5" height="8.5" rx="2.2" fill="rgb(var(--accent-rgb))" />
              </svg>
              <span>Model<span className="font-bold text-accent-ink">Registry</span></span>
            </Link>
            <p className="mt-2 max-w-64 text-small leading-relaxed text-fg-muted sm:max-w-60">
              An open index of AI models, their sources, and release history.
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-caption font-sans tabular-nums text-fg-muted">
              <span>{modelsData.length} models</span>
              <span className="h-3 w-px bg-black/10 dark:bg-white/15" aria-hidden="true" />
              <span className="whitespace-nowrap">Revised {revisedLabel}</span>
            </p>
            {/* Peerlist listing badge. Two anchors instead of one image
                swapped by script: the theme is a class on <html>, so each
                state can render the artwork it was designed for with no
                client hook and no flash of the wrong theme. */}
            <div className="mt-4 max-w-[260px]">
              <a
                href="https://peerlist.io/tirupmehta/project/modelregistry"
                target="_blank"
                rel="noopener noreferrer"
                className="block dark:hidden"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- third-party hosted badge; next/image would need a remotePatterns entry for peerlist.io */}
                <img
                  src="https://peerlist.io/api/v1/projects/embed/PRJHA9EJ9LDKNMRJG3J9OD89NDD7D6?showUpvote=true&theme=light"
                  alt="ModelRegistry on Peerlist"
                  width={296}
                  height={72}
                  loading="lazy"
                  decoding="async"
                  className="h-auto w-full"
                />
              </a>
              <a
                href="https://peerlist.io/tirupmehta/project/modelregistry"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden dark:block"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- third-party hosted badge; next/image would need a remotePatterns entry for peerlist.io */}
                <img
                  src="https://peerlist.io/api/v1/projects/embed/PRJHA9EJ9LDKNMRJG3J9OD89NDD7D6?showUpvote=true&theme=dark"
                  alt="ModelRegistry on Peerlist"
                  width={296}
                  height={72}
                  loading="lazy"
                  decoding="async"
                  className="h-auto w-full"
                />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-6 pt-5 sm:contents">
            <nav aria-label="Explore models" className="flex flex-col items-start gap-2 text-small">
              <h2 className="mb-1 text-caption font-medium text-fg-muted">Explore</h2>
              <Link href="/flagships" className={linkClass}>Flagships</Link>
              <Link href="/best" className={linkClass}>Best by task</Link>
              <Link href="/best/voice" className={linkClass}>Best voice model</Link>
              <Link href="/best/video" className={linkClass}>Best video model</Link>
              <Link href="/best/decisions" className={linkClass}>Best decision model</Link>
              <Link href="/score" className={linkClass}>Overall ranking</Link>
              <Link href="/irt" className={linkClass}>IRT board</Link>
              <Link href="/compare" className={linkClass}>Comparisons</Link>
              <Link href="/companies" className={linkClass}>Laboratories</Link>
              <Link href="/timeline" className={linkClass}>Release timeline</Link>
              <Link href="/alerts" className={linkClass}>Model Alerts</Link>
              <Link href="/suggest" className={linkClass}>Suggest a model</Link>
            </nav>

            <nav aria-label="Registry resources" className="flex flex-col items-start gap-2 text-small">
              <h2 className="mb-1 text-caption font-medium text-fg-muted">Registry</h2>
              <Link href="/pricing" className={linkClass}>Pricing</Link>
              <Link href="/insights" className={linkClass}>Insights</Link>
              <Link href="/context" className={linkClass}>Context windows</Link>
              <Link href="/licenses" className={linkClass}>Licenses</Link>
              <Link href="/modalities" className={linkClass}>Modalities</Link>
              <Link href="/retired" className={linkClass}>Retired models</Link>
            </nav>

            <nav aria-label="About and developer resources" className="flex flex-col items-start gap-2 text-small">
              <h2 className="mb-1 text-caption font-medium text-fg-muted">About and data</h2>
              <Link href="/methodology" className={linkClass}>Methodology</Link>
              <Link href="/trust" className={linkClass}>Trust &amp; scope</Link>
              <Link href="/verify" className={linkClass}>Verify snapshot</Link>
              <Link href="/about" className={linkClass}>About</Link>
              <Link href="/analytics" className={linkClass}>Site analytics</Link>
              <Link href="/contact" className={linkClass}>Contact</Link>
              <Link href="/privacy" className={linkClass}>Privacy</Link>
              <Link href="/terms" className={linkClass}>Terms</Link>
              <Link href="/editorial-policy" className={linkClass}>Editorial policy</Link>
              <Link href="/changelog" className={linkClass}>Changelog</Link>
              <Link href="/docs" className={linkClass}>API &amp; docs</Link>
            </nav>

            {/* Mobile only: fills the second row of the link grid and keeps
                the machine-readable endpoints out of the bottom bar, which
                was five vertically stacked links on narrow screens. */}
            <nav aria-label="Data and source endpoints" className="flex flex-col items-start gap-2 text-small sm:hidden">
              <h2 className="mb-1 text-caption font-medium text-fg-muted">Data</h2>
              <a href="/api/v1/models" className={linkClass}>JSON API</a>
              <a href="/rss.xml" className={linkClass}>RSS</a>
              <a href="/llms.txt" className={linkClass}>llms.txt</a>
              <Link href="/open-source" className={linkClass}>Open source</Link>
              <a href="https://github.com/TirupMehta/ModelRegistry" target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${linkClass}`}>
                GitHub <ArrowUpRight size={11} aria-hidden="true" />
              </a>
            </nav>
          </div>
        </div>

        <div className="flex flex-row items-center justify-between gap-3 border-t border-black/[0.07] dark:border-white/[0.07] pt-4 text-left">
          <p className="text-caption font-sans tabular-nums text-fg-muted">
            © {currentYear} ModelRegistry
          </p>
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 text-caption font-medium sm:gap-x-4">
            <a href="/api/v1/models" className={`hidden sm:inline ${linkClass}`}>JSON API</a>
            <a href="/rss.xml" className={`hidden sm:inline ${linkClass}`}>RSS</a>
            <a href="/llms.txt" className={`hidden sm:inline ${linkClass}`}>llms.txt</a>
            <Link href="/open-source" className={`hidden sm:inline ${linkClass}`}>Open source</Link>
            <a href="https://github.com/TirupMehta/ModelRegistry" target="_blank" rel="noopener noreferrer" className={`hidden sm:inline-flex items-center gap-1 ${linkClass}`}>
              GitHub <ArrowUpRight size={11} aria-hidden="true" />
            </a>
            <FeedbackToggle />
          </div>
        </div>
      </div>
    </footer>
  )
}
