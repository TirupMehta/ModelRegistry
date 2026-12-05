"use client"

import { useEffect } from "react"
import Link from "next/link"

// Route-level boundary. It renders inside the root layout, so the footer and
// the site chrome stay put while only the failed segment is replaced.
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // In production the digest is the only handle a server error has in the
    // logs, so the message is logged and the digest is shown to the reader.
    console.error(error)
  }, [error])

  return (
    <main
      id="content"
      tabIndex={-1}
      className="flex min-h-[60vh] items-center justify-center px-4 py-20 focus:outline-none"
    >
      <div className="w-full max-w-lg">
        <p className="font-mono text-caption tabular-nums text-fg-muted">
          {error.digest ? `Reference ${error.digest}` : "Server error"}
        </p>
        <h1 className="mt-3 font-display text-page font-semibold tracking-tight text-fg-strong">
          This page could not be rendered.
        </h1>
        <p className="mt-3 text-title leading-7 text-fg">
          The rest of the registry is still available. Retry this page, or go back to the index.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <button
            type="button"
            onClick={reset}
            className="ink-solid inline-flex h-9 cursor-pointer items-center rounded-lg px-4 text-small font-medium transition-colors hover:bg-accent"
          >
            Try again
          </button>
          <Link
            href="/"
            className="text-small font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            Back to the index
          </Link>
        </div>
      </div>
    </main>
  )
}
