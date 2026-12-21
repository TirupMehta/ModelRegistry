import { createHash } from "crypto"
import { NextResponse } from "next/server"
import {
  ANALYTICS_CACHE_SECONDS,
  DEFAULT_ANALYTICS_RANGE,
  isAnalyticsRange,
  type AnalyticsErrorCode,
  type AnalyticsErrorPayload,
  type AnalyticsPayload,
} from "@/lib/analytics-types"
import {
  PostHogQueryError,
  fetchPostHogAnalytics,
  isPostHogQueryConfigured,
} from "@/lib/posthog-query"

/**
 * Aggregate analytics for /analytics.
 *
 * Reads events from PostHog on the server with a personal API key that never
 * reaches the browser. Only counts, route templates, referrer names and event
 * names leave this route. No visitor ids, URLs with query strings, emails or
 * raw PostHog error bodies are returned.
 *
 * GET responses are cached at the CDN for thirty minutes, served stale while
 * revalidating and stale on error, so PostHog is queried once per range per
 * cache window instead of once per page view. Responses carry an ETag derived
 * from the payload, so a revalidation that finds the same figures answers 304
 * with no body; errors are never cached.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const CACHE_CONTROL = `public, max-age=0, s-maxage=${ANALYTICS_CACHE_SECONDS}, stale-while-revalidate=${
  ANALYTICS_CACHE_SECONDS * 2
}, stale-if-error=86400`

function respond(body: unknown, status: number, cacheControl: string, etag?: string) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": cacheControl,
      "CDN-Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      ...(etag ? { ETag: etag } : {}),
    },
  })
}

/** Strong validator for one payload: identical figures, identical tag. */
function payloadEtag(payload: AnalyticsPayload): string {
  return `"${createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 32)}"`
}

function ifNoneMatchMatches(request: Request, etag: string): boolean {
  return (request.headers.get("if-none-match") ?? "")
    .split(",")
    .map((token) => token.trim().replace(/^W\//, ""))
    .filter(Boolean)
    .some((token) => token === etag || token === "*")
}

function errorBody(error: AnalyticsErrorCode): AnalyticsErrorPayload {
  return { ok: false, error }
}

export async function GET(request: Request) {
  const range = new URL(request.url).searchParams.get("range") ?? DEFAULT_ANALYTICS_RANGE
  if (!isAnalyticsRange(range)) {
    return respond(errorBody("invalid_range"), 400, "no-store")
  }
  if (!isPostHogQueryConfigured()) {
    return respond(errorBody("not_configured"), 503, "no-store")
  }

  try {
    const payload = await fetchPostHogAnalytics(range)
    const etag = payloadEtag(payload)
    if (ifNoneMatchMatches(request, etag)) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": CACHE_CONTROL,
          "CDN-Cache-Control": CACHE_CONTROL,
          "X-Content-Type-Options": "nosniff",
        },
      })
    }
    return respond(payload, 200, CACHE_CONTROL, etag)
  } catch (error) {
    let code: AnalyticsErrorCode = "upstream_unavailable"
    let status = 502
    if (error instanceof PostHogQueryError) {
      if (error.status === 429) {
        code = "rate_limited"
        status = 429
      } else if (error.status === 504) {
        code = "timeout"
        status = 504
      }
      // Log the status only: never the query text, key or upstream body.
      console.error(`[analytics] PostHog query failed (status ${error.status})`)
    } else {
      console.error("[analytics] PostHog query failed (unexpected error)")
    }
    return respond(errorBody(code), status, "no-store")
  }
}
