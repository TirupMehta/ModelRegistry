import Link from "next/link"

// Feeds, API routes, large documents and external sites get a plain <a>: Next
// <Link> would prefetch them on every page view.
const PLAIN_LINK_RE = /^(https?:\/\/|\/(?:api|rss\.xml|feed\.json|llms(?:-full)?\.txt|openapi\.json|data|schema)(?:\/|$|\?))/

export default function DocLink({ href, children }: { href: string; children: React.ReactNode }) {
  const cls = "text-accent-ink hover:underline underline-offset-2"
  if (PLAIN_LINK_RE.test(href)) {
    return (
      <a href={href} className={cls}>
        {children}
      </a>
    )
  }
  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  )
}
