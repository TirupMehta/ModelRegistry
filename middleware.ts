import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { apiError } from "@/lib/api-errors"
import { acceptsHtml, prefersMarkdown } from "@/lib/content-negotiation"

/**
 * Content negotiation and terminal/agent conveniences.
 *
 * 1. `Accept: text/markdown` on any page route is rewritten to /api/markdown,
 *    which renders the same content as Markdown. The rewrite keeps the public
 *    URL, and the route keeps the real status code (404 stays 404).
 * 2. `curl /` without an HTML or Markdown preference still gets the plain-text
 *    CLI table; an explicit `Accept: text/html` always returns the page.
 * 3. `/api/v1/*` is documented as read-only. Unsupported methods get a JSON 405
 *    with an Allow header instead of an empty framework response.
 * 4. Trailing slashes are redirected to the canonical URL. Next's own redirect
 *    is disabled (see skipTrailingSlashRedirect) so the PostHog proxy can keep
 *    its byte-exact paths; without this, `/privacy/` would be a second 200.
 *
 * The matcher skips Next's own asset routes; everything else is cheap header
 * work for a pass-through request.
 */

// Asset, framework and PostHog proxy paths never need content negotiation.
const NON_PAGE_PREFIXES = ["/_next/", "/api/", "/ingest/"]
const FILE_EXTENSION = /\.[a-z0-9]{1,8}$/i

// One hostname serves the registry. The project's auto-assigned domain still
// answers 200 for every page, so a crawler that finds it spends requests on a
// second copy of the same records. mr.tirup.in already redirects at the domain
// level; this closes the remaining public duplicate.
const CANONICAL_HOST = "modelregistry.tirup.in"
const MIRROR_HOSTS = new Set(["modelregistry.vercel.app"])

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const method = request.method.toUpperCase()

  // The Host header, not nextUrl: behind a proxy the two can differ, and this
  // rule must survive whichever one the platform fills in.
  const host = ((request.headers.get("host") || request.nextUrl.hostname) ?? "").split(":")[0].toLowerCase()
  if (MIRROR_HOSTS.has(host)) {
    const target = new URL(request.url)
    target.protocol = "https:"
    target.hostname = CANONICAL_HOST
    target.port = ""
    if (target.pathname.length > 1) target.pathname = target.pathname.replace(/\/+$/, "")
    return NextResponse.redirect(target, 308)
  }

  // One URL per resource. `/ingest` never reaches middleware, so the proxy keeps
  // the trailing slashes its endpoints depend on.
  if (pathname.length > 1 && pathname.endsWith("/")) {
    const target = new URL(request.url)
    target.pathname = pathname.replace(/\/+$/, "")
    return NextResponse.redirect(target, 308)
  }

  // Meta's indexer re-reads the site in bulk: on 2026-11-28 it rendered ~118
  // pages 50-215 times in two hours and spent 70% of the day's edge requests on
  // one crawl. robots.txt says the same thing, but a crawler that ignores it
  // must not get a full JS render (and its beacons) each time, so the block is
  // enforced here too. Link previews use facebookexternalhit, which is a
  // different agent and keeps working.
  if ((request.headers.get("user-agent") || "").toLowerCase().includes("meta-webindexer")) {
    return new NextResponse("This crawler is not permitted. See /robots.txt.\n", {
      status: 403,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=86400",
      },
    })
  }

  // Read-only API: answer method misuse with the shared JSON error contract.
  if (pathname === "/api/v1" || pathname.startsWith("/api/v1/")) {
    if (method === "OPTIONS") {
      return new NextResponse(null, {
        status: 204,
        headers: {
          Allow: "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": "Accept, If-None-Match, Content-Type",
          "Access-Control-Max-Age": "86400",
        },
      })
    }
    if (method !== "GET" && method !== "HEAD") {
      return apiError({
        status: 405,
        code: "method_not_allowed",
        message: `${method} is not supported on ${pathname}.`,
        hint: "The registry is read-only: use GET or HEAD.",
        headers: { Allow: "GET, HEAD, OPTIONS" },
      })
    }
  }

  // `.md` URL variant (llms.txt / Mintlify convention): `/docs.md`,
  // `/models/{id}.md`, `/companies/{id}.md` and friends return the Markdown
  // rendering of the same page, so an agent can fetch Markdown by URL alone
  // without content negotiation. Skill and attribution artifacts are exempt:
  // they are files in their own right, not page variants.
  const isExemptMarkdownFile = /(^|\/)skill\.md$/i.test(pathname) || /^\/attributions\.md$/i.test(pathname)
  if (!isExemptMarkdownFile && /\.md$/i.test(pathname) && !NON_PAGE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    const clean = pathname.replace(/\.md$/i, "") || "/"
    const url = request.nextUrl.clone()
    url.pathname = clean === "/" ? "/api/markdown" : `/api/markdown${clean}`
    url.search = ""
    return NextResponse.rewrite(url)
  }

  const isMachinePath =
    pathname.startsWith("/.well-known/") ||
    pathname === "/mcp" ||
    pathname.startsWith("/mcp/") ||
    pathname === "/latest"
  const isPagePath =
    !isMachinePath &&
    !NON_PAGE_PREFIXES.some((prefix) => pathname.startsWith(prefix)) &&
    !FILE_EXTENSION.test(pathname)

  if (isPagePath && prefersMarkdown(request.headers.get("accept"))) {
    // Path form, not query form: Next drops the query string on a rewrite to a
    // route handler, which silently served the homepage for every page.
    const url = request.nextUrl.clone()
    url.pathname = pathname === "/" ? "/api/markdown" : `/api/markdown${pathname}`
    url.search = ""
    return NextResponse.rewrite(url)
  }

  const prefersHtml = acceptsHtml(request.headers.get("accept"))

  // A terminal `curl /` gets the clean CLI table. An explicit `Accept: text/html`
  // always wins: a client that asked for the page must not be handed a table.
  if (
    pathname === "/" &&
    !prefersHtml &&
    (request.headers.get("user-agent") || "").toLowerCase().includes("curl")
  ) {
    return NextResponse.rewrite(new URL("/api/v1/cli", request.url))
  }

  // Pass-through for the HTML variant. Next rewrites the Vary header after
  // middleware runs (it owns the RSC values), so appending "Accept" here would
  // be discarded. The Markdown route sets `Vary: Accept` itself; on HTML pages
  // the header has to be added by the edge/CDN if a shared cache ever stores
  // both variants under one key.
  return NextResponse.next()
}

export const config = {
  // PostHog's /ingest proxy is excluded: it is machine traffic, not a page, and
  // must pass through without content negotiation or middleware overhead.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|ingest(?:/|$)).*)"],
}
