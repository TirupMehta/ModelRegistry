/** @type {import('next').NextConfig} */

/**
 * Advisory rate budget. Advertised on every /api response so agents can
 * self-throttle instead of discovering the limit through 429s. The edge may
 * throttle a misbehaving client earlier; a 429 carries Retry-After. The same
 * numbers are documented in app/docs/page.tsx and public/openapi.json.
 */
const RATE_LIMIT_HEADERS = [
  { key: "RateLimit", value: '"default";r=600;t=60' },
  { key: "RateLimit-Policy", value: '"default";q=600;w=60' },
  { key: "X-RateLimit-Limit", value: "600" },
  { key: "X-RateLimit-Window", value: "60" },
  { key: "X-RateLimit-Policy", value: "600;w=60" },
]

/**
 * PostHog ingestion proxy. Capture, decide and flags go to /ingest on our own
 * origin, which keeps them first-party and working through blockers that target
 * *.posthog.com. Static assets are not rewritten here: app/ingest/static/[...path]
 * fetches and CDN-caches them, so a visitor's array.js is not origin transfer on
 * every page view. Both default to the US Cloud region and follow
 * NEXT_PUBLIC_POSTHOG_HOST for EU or self-hosted installs.
 */
const posthogHost = (process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/+$/, "")

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // PostHog's proxy endpoints are path-sensitive; a trailing-slash redirect
  // would turn a capture into a GET of the wrong URL.
  skipTrailingSlashRedirect: true,
  // The leaderboard was folded into /best, which answers the same questions by task.
  async redirects() {
    return [{ source: "/leaderboard", destination: "/best", permanent: true }]
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            // Report-only on purpose. The site is statically prerendered, so a
            // nonce-based script policy would force every page to render per
            // request and undo the request budget work. This policy blocks every
            // injection vector that does not depend on a nonce (object, base,
            // forms, unknown script and style hosts) and reports the rest, so it
            // can be watched for a week before it is enforced by dropping the
            // -Report-Only suffix.
            key: "Content-Security-Policy-Report-Only",
            value: [
              "default-src 'self'",
              "base-uri 'self'",
              "object-src 'none'",
              "frame-ancestors 'none'",
              "form-action 'self'",
              "script-src 'self' 'unsafe-inline' https://*.vercel-scripts.com https://*.vercel-insights.com",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "font-src 'self' data:",
              "connect-src 'self' https://*.vercel-insights.com https://*.vercel-scripts.com",
              "manifest-src 'self'",
              "worker-src 'self' blob:",
              "upgrade-insecure-requests",
            ].join("; "),
          },
        ],
      },
      { source: "/api", headers: RATE_LIMIT_HEADERS },
      { source: "/api/:path*", headers: RATE_LIMIT_HEADERS },
      // Machine files are for agents and feeds, not search results. They stay
      // fully crawlable and linked; noindex only keeps them out of the index so
      // the crawl budget stays on the HTML pages people search for.
      { source: "/llms.txt", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      { source: "/llms-full.txt", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      { source: "/rss.xml", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      { source: "/feed.json", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      { source: "/openapi.json", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      { source: "/latest", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      // Snapshot artifacts are text a verifier downloads and reads, not
      // certificates or PGP blocks. Say so, so curl, browsers and agents do not
      // guess from the extension.
      {
        source: "/verify/manifest.sig",
        headers: [
          { key: "Content-Type", value: "text/plain; charset=utf-8" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
      {
        source: "/.well-known/modelregistry-pubkey.pem",
        headers: [
          { key: "Content-Type", value: "application/x-pem-file" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
      {
        source: "/api/alerts/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "https://modelregistry.tirup.in" },
          { key: "Access-Control-Allow-Methods", value: "POST,OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type" },
        ],
      },
    ]
  },
  async rewrites() {
    return [
      {
        // Capture, decide and flags. Static assets under /ingest/static are a
        // filesystem route (app/ingest/static), which takes precedence over
        // this afterFiles rewrite and serves them from cache.
        source: "/ingest/:path*",
        destination: `${posthogHost}/:path*`,
      },
      {
        // Agent Skills discovery index (v0.2.0): canonical route lives at
        // /api/agent-skills; the well-known URI rewrites to it.
        source: "/.well-known/agent-skills/index.json",
        destination: "/api/agent-skills",
      },
    ]
  },
}

export default nextConfig
