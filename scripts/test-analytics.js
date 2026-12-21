/**
 * Analytics guards.
 *
 * PostHog is useful only if it stays private and never slows the first paint.
 * These checks keep the implementation honest at the source level:
 *
 *   1. the SDK is deferred and proxied, never bundled into first-load JS;
 *   2. the project is configured aggregate-only (no replay, autocapture,
 *      surveys, ad cookies or cross-site tracking);
 *   3. analytics is inert without a project key;
 *   4. no email address or form text reaches an analytics event;
 *   5. every surface that should describe analytics actually does.
 */
const fs = require("fs")
const path = require("path")

const ROOT = path.resolve(__dirname, "..")
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8")

let failures = 0
function check(name, ok, detail = "") {
  if (ok) console.log(`  ok: '${name}'`)
  else {
    failures++
    console.error(`  ✗ ${name} ${detail}`)
  }
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`
    if (entry.isDirectory()) walk(rel, out)
    else if (/\.(tsx?|jsx?|mjs)$/.test(entry.name)) out.push(rel)
  }
  return out
}
const sources = [...walk("app"), ...walk("components"), ...walk("lib")]

console.log("First load")
const layout = read("app/layout.tsx")
const provider = read("components/posthog-analytics.tsx")
const analytics = read("lib/analytics.ts")
check("the root layout mounts the PostHog loader", layout.includes('import PostHogAnalytics from "@/components/posthog-analytics"') && layout.includes("<PostHogAnalytics />"))
check("the browser bundle is deferred, not in the route bundle", provider.includes('strategy="lazyOnload"') && provider.includes("src={POSTHOG_SCRIPT_SRC}"))
const bundled = sources.filter((file) => /from\s+["']posthog-js["']|require\(["']posthog-js["']\)/.test(read(file)))
check("posthog-js is never imported into the Next.js bundle", bundled.length === 0, bundled.join(", "))
check("the loader renders nothing without a project key", provider.includes("if (!POSTHOG_KEY) return null"))

console.log("Privacy configuration")
for (const [option, value] of [
  ["autocapture", "false"],
  ["disable_session_recording", "true"],
  ["disable_surveys", "true"],
  ["disable_external_dependency_loading", "true"],
  ["advanced_disable_feature_flags", "true"],
  ["respect_dnt", "true"],
  ['persistence', '"localStorage"'],
]) {
  const pattern = new RegExp(`${option}:\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)
  check(`analytics config sets ${option}`, pattern.test(analytics))
}
check("GeoIP is disabled on every event", analytics.includes("$geoip_disable = true"))
check("pageviews carry the cleaned route", analytics.includes("properties.route = routeTemplate(pathname)"))
check("pageviews follow client-side navigation", analytics.includes('capture_pageview: "history_change"'))
check("routeTemplate collapses model, lab, comparison and task ids", ["models", "companies", "compare", "best"].every((root) => analytics.includes(`"${root}"`)))
check("heatmaps are explicitly off", analytics.includes("enable_heatmaps: false"))
check("a saved opt-out survives reloads", analytics.includes("opt_out_capturing_by_default: isAnalyticsOptedOut()"))
check("capture() honours the local opt-out", analytics.includes("isAnalyticsOptedOut()) return"))
check("the privacy page mounts the opt-out switch", read("app/privacy/page.tsx").includes("<AnalyticsOptOut />"))
check("the switch applies the choice to a running client", read("components/analytics-opt-out.tsx").includes("setAnalyticsOptOut"))

console.log("First-party proxy and cached assets")
const config = read("next.config.mjs")
check("events are proxied at /ingest", config.includes('source: "/ingest/:path*"'))
check("static assets are not rewritten per request", !config.includes('source: "/ingest/static/:path*"'))
const assetRoute = read("app/ingest/static/array.js/route.ts")
check("the cached asset route exists", assetRoute.includes("export async function GET"))
check("the asset route caches at the CDN for a day", assetRoute.includes("s-maxage=86400") && assetRoute.includes("CDN-Cache-Control"))
check("the asset route reads the regional -assets host", assetRoute.includes('-assets.i.posthog.com'))
check("the asset route serves one known file, not an open proxy", assetRoute.includes("/static/array.js") && !assetRoute.includes("params"))
const middleware = read("middleware.ts")
check("middleware skips /ingest", middleware.includes("ingest(?:/|$)") && middleware.includes('"/ingest/"'))
check("the browser bundle is same-origin", analytics.includes('POSTHOG_SCRIPT_SRC = "/ingest/static/array.js"'))
check("events post to the same-origin proxy", analytics.includes('api_host: "/ingest"'))
check(
  "the privacy page describes the /ingest forward",
  /<Key>\/ingest<\/Key> on this domain/.test(read("app/privacy/page.tsx").replace(/\s+/g, " ")),
)

console.log("Events and data minimisation")
const waitlist = read("app/api/alerts/waitlist/route.ts")
check("waitlist success is counted after the response", waitlist.includes("after(() => captureServerEvent") && waitlist.includes('"waitlist_signup"'))
check("the waitlist event carries no email address", !/captureServerEvent\([\s\S]{0,200}?(validation\.email|record\.email)/.test(waitlist))
const suggestion = read("components/model-suggestion-form.tsx")
check("the suggestion event records shape, not text", suggestion.includes('capture("model_suggestion_prepared"') && suggestion.includes("has_date") && suggestion.includes("has_summary"))
check("model pages report a view", read("app/models/[id]/page.tsx").includes('event="model_viewed"'))
check("comparison pages report a view", read("app/compare/[slug]/page.tsx").includes('event="compare_viewed"'))
check("best-by-task pages report a view", read("app/best/[task]/page.tsx").includes('event="best_viewed"'))
check("the copy button reports a copy without its text", read("components/copy-button.tsx").includes('capture("content_copied", { label })'))

const propertyLines = sources.flatMap((file) =>
  read(file)
    .split(/\r?\n/)
    .filter((line) => /capture(ServerEvent)?\(/.test(line))
    .map((line) => `${file}: ${line.trim()}`),
)
const leaks = propertyLines.filter((line) => /\b(email|distinctId)\b\s*:/.test(line) && !line.includes("distinctId: `server_"))
check("no analytics call sends an email or a caller-supplied distinct id", leaks.length === 0, leaks.join("; "))

// Every event the code sends must be described on the privacy page. A new event
// that skips the policy is a privacy regression, not just missing documentation.
const EVENT_DESCRIPTIONS = {
  model_viewed: "a model page view",
  compare_viewed: "a comparison view",
  best_viewed: "a best by task page view",
  content_copied: "a copied prompt",
  share_card_downloaded: "a downloaded share card",
  waitlist_signup: "a completed waitlist signup",
  model_suggestion_prepared: "a submitted model suggestion",
}
const sentEvents = [
  ...new Set(
    sources.flatMap((file) => {
      const src = read(file)
      return [
        ...[...src.matchAll(/capture(?:ServerEvent)?\(\s*"([a-z0-9_]+)"/g)].map((m) => m[1]),
        ...[...src.matchAll(/<AnalyticsEvent[^>]*\sevent="([a-z0-9_]+)"/g)].map((m) => m[1]),
      ]
    }),
  ),
]
const undocumentedEvents = sentEvents.filter((event) => !EVENT_DESCRIPTIONS[event])
check(
  "every analytics event has a privacy-page description",
  sentEvents.length >= 6 && undocumentedEvents.length === 0,
  undocumentedEvents.join(", "),
)
const privacyPage = read("app/privacy/page.tsx")
// JSX wraps prose across lines, so compare against whitespace-collapsed text.
const privacyText = privacyPage.replace(/\s+/g, " ")
const unstatedEvents = Object.entries(EVENT_DESCRIPTIONS).filter(
  ([event, phrase]) => sentEvents.includes(event) && !privacyText.includes(phrase),
)
check("the privacy page names every analytics event", unstatedEvents.length === 0, unstatedEvents.map(([event]) => event).join(", "))
check("the Markdown policy lists the share card event", read("lib/markdown.ts").includes("downloaded share card"))

console.log("Public analytics dashboard")
const analyticsPage = read("app/analytics/page.tsx")
const dashboard = read("components/analytics/analytics-dashboard.tsx")
const chart = read("components/analytics/traffic-chart.tsx")
const analyticsApi = read("app/api/analytics/route.ts")
const queryLib = read("lib/posthog-query.ts")
const analyticsTypes = read("lib/analytics-types.ts")
const clientAnalyticsFiles = [
  "app/analytics/page.tsx",
  "components/analytics/analytics-dashboard.tsx",
  "components/analytics/traffic-chart.tsx",
  "components/analytics/range-switcher.tsx",
  "components/analytics/count-up.tsx",
]
check(
  "the analytics page mounts the dashboard island with shared metadata",
  analyticsPage.includes("<AnalyticsDashboard") &&
    analyticsPage.includes("withShare(") &&
    analyticsPage.includes('canonical: `${SITE}/analytics`'),
)
check(
  "the dashboard opens on the default range and reads its own aggregate endpoint",
  dashboard.includes("useState<AnalyticsRange>(DEFAULT_ANALYTICS_RANGE)") &&
    dashboard.includes("fetch(`/api/analytics?range=${range}`"),
)
check(
  "both the page and the API default to the last seven days",
  analyticsTypes.includes('DEFAULT_ANALYTICS_RANGE: AnalyticsRange = "7d"') &&
    analyticsApi.includes("?? DEFAULT_ANALYTICS_RANGE"),
)
check(
  "no client analytics file imports the reader or names a server secret",
  clientAnalyticsFiles.every((file) => {
    const src = read(file)
    return !/posthog-query|posthog-node|POSTHOG_PERSONAL_API_KEY|POSTHOG_PROJECT_ID/.test(src)
  }),
)
check(
  "the reader uses a server-only personal key and project id",
  queryLib.includes('readEnv("POSTHOG_PERSONAL_API_KEY")') &&
    queryLib.includes('readEnv("POSTHOG_PROJECT_ID")') &&
    !queryLib.includes("NEXT_PUBLIC_POSTHOG_KEY"),
)
check(
  "only the published ranges reach the query builder",
  analyticsApi.includes("isAnalyticsRange(range)") &&
    analyticsTypes.includes('["7d", "30d", "90d"]') &&
    read("app/api/analytics/route.ts").includes("if (!isAnalyticsRange(range))"),
)
check(
  "the aggregate endpoint caches at the edge and never caches errors",
  analyticsApi.includes("s-maxage=${ANALYTICS_CACHE_SECONDS}") &&
    analyticsApi.includes('"no-store"'),
)
check(
  "route labels are collapsed templates derived from the shared cleaner",
  queryLib.includes("routeTemplate(path)") && chart.includes("formatCount(shown.pageviews)"),
)
check("the analytics page has its own share card", read("lib/share.ts").includes('case "/analytics"'))

console.log("Documentation")
const env = read(".env.example")
check(".env.example documents the project key and host", env.includes("NEXT_PUBLIC_POSTHOG_KEY") && env.includes("NEXT_PUBLIC_POSTHOG_HOST"))
check(
  ".env.example documents the dashboard reader keys as server-only",
  env.includes("POSTHOG_PERSONAL_API_KEY=") &&
    env.includes("POSTHOG_PROJECT_ID=") &&
    env.includes("Never prefix them with NEXT_PUBLIC_"),
)
check(
  "the reader key never appears in the public production env file",
  !read(".env.production").includes("POSTHOG_PERSONAL_API_KEY") &&
    !read("wrangler.jsonc").includes("POSTHOG_PERSONAL_API_KEY"),
)
check("the privacy page names PostHog and the regional host", read("app/privacy/page.tsx").includes("PostHog") && read("app/privacy/page.tsx").includes("EU region"))
check("the Markdown privacy policy matches", read("lib/markdown.ts").includes("**Analytics**: PostHog records") && read("lib/markdown.ts").includes("PostHog records page views"))
check("the Markdown policy matches the /ingest forward", read("lib/markdown.ts").includes("The browser talks to /ingest on this domain"))
check("the README explains setup", read("README.md").includes("NEXT_PUBLIC_POSTHOG_KEY=phc_") && read("README.md").includes("Discard client IP data"))
check(
  "the README explains the /analytics reader",
  read("README.md").includes("POSTHOG_PERSONAL_API_KEY=phx_") &&
    read("README.md").includes("POSTHOG_PROJECT_ID=") &&
    read("README.md").includes("Query Read"),
)

if (failures > 0) {
  console.error(`\n❌ Analytics guards failed: ${failures}.`)
  process.exit(1)
}
console.log("\n✔ Analytics stays deferred, private and documented.")
