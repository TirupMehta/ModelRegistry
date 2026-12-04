import type { NextRequest } from "next/server"

/**
 * Cached, first-party array.js.
 *
 * A rewrite from /ingest/static/* to PostHog made every visitor's 411 KB
 * bundle a Fast Origin Transfer event. This static route fetches it once at
 * build, then answers from Next's ISR cache and the CDN for a day: the browser
 * still sees one same-origin URL (so blockers that target *.posthog.com do not
 * drop analytics), but the origin only moves the bytes once per revalidation.
 *
 * It is a static path, not a catch-all, so it is matched before the
 * /ingest/:path* rewrite that handles capture and decide. Every other
 * /ingest/static/* path still reaches PostHog through that rewrite, but this
 * configuration only loads array.js (external dependency loading is off).
 */

export const revalidate = 86400

const ASSETS_HOST = (() => {
  const host = (process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/+$/, "")
  return /^https:\/\/[a-z0-9-]+\.i\.posthog\.com$/.test(host)
    ? host.replace(".i.posthog.com", "-assets.i.posthog.com")
    : host
})()

const CACHE_CONTROL = "public, s-maxage=86400, stale-while-revalidate=604800"

export async function GET(_request: NextRequest) {
  let upstream: Response
  try {
    upstream = await fetch(`${ASSETS_HOST}/static/array.js`, {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(15000),
    })
  } catch (error) {
    // A failed fetch is an unavailable analytics asset, never a page error.
    console.warn(`[posthog] array.js fetch failed: ${error instanceof Error ? error.message : String(error)}`)
    return new Response("Analytics asset unavailable", {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    })
  }

  if (!upstream.ok) {
    return new Response("Analytics asset unavailable", {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    })
  }

  const body = await upstream.arrayBuffer()
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": CACHE_CONTROL,
      "CDN-Cache-Control": CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
    },
  })
}
