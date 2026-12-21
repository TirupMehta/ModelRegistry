/**
 * scripts/test-analytics-page.js
 *
 * Offline checks for the /analytics reader and its formatting layer. No
 * network and no PostHog key are needed: fetch is mocked with Query API rows
 * shaped exactly like the HogQL endpoint returns them.
 *
 * Covers:
 *   1. number, date and range formatting;
 *   2. server-only credentials and app host derivation (US, EU, override);
 *   3. query execution, auth header, project path and result parsing;
 *   4. route collapsing, self-referral removal, event filtering and limits;
 *   5. caching, and that failures are never cached.
 */
const fs = require("fs")
const path = require("path")
const vm = require("vm")
const ts = require("typescript")
const { load } = require("./lib/ts-load")

const ROOT = path.resolve(__dirname, "..")
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8")

let failures = 0
function check(name, ok, detail = "") {
  if (ok) {
    console.log(`  ok: '${name}'`)
  } else {
    failures += 1
    console.error(`  ✗ ${name}${detail ? ` -> ${detail}` : ""}`)
  }
}

/* 1. Formatting -------------------------------------------------------- */
console.log("Formatting")
const fmt = load("lib/analytics-format.ts")
check("formatCount groups thousands", fmt.formatCount(12480) === "12,480")
check("formatCount guards negatives and NaN", fmt.formatCount(-4) === "0" && fmt.formatCount(Number.NaN) === "0")
check("formatCompact abbreviates thousands", fmt.formatCompact(12480) === "12.5K" && fmt.formatCompact(420) === "420")
check("formatDay reads UTC days", fmt.formatDay("2026-12-21") === "Dec 21")
check("formatDayRange keeps one year once", fmt.formatDayRange("2026-11-22", "2026-12-21") === "Nov 22 to Dec 21, 2026")
check("formatDayRange names both years across a boundary", fmt.formatDayRange("2025-12-22", "2026-01-20") === "Dec 22, 2025 to Jan 20, 2026")
check("formatUtcTime prints a UTC clock", /^\d{2}:\d{2} UTC$/.test(fmt.formatUtcTime("2026-12-21T08:42:00.000Z")))

/* 2. Loader with a mocked env and fetch -------------------------------- */
const env = {}
const analyticsLib = load("lib/analytics.ts")
const analyticsTypes = load("lib/analytics-types.ts")

const calls = []
let mode = "ok"
let mockFetch = async (url, init) => {
  calls.push({ url: String(url), init })
  if (mode === "timeout") {
    const error = new Error("timed out")
    error.name = "TimeoutError"
    throw error
  }
  if (mode === "429") return new Response("{}", { status: 429 })
  if (mode === "malformed") return new Response(JSON.stringify({ results: null }), { status: 200 })
  const body = JSON.parse(init.body)
  return new Response(JSON.stringify({ results: resultsFor(body.name) }), { status: 200 })
}

function utcDate(offset) {
  const now = new Date()
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  return new Date(today - offset * 86_400_000).toISOString().slice(0, 10)
}

function resultsFor(name) {
  if (name === "modelregistry_analytics_totals") {
    return [
      ["current", 120, 300, 180],
      ["previous", 100, 250, 150],
    ]
  }
  if (name === "modelregistry_analytics_daily") {
    return [
      [utcDate(6), 110, 240],
      [utcDate(3), 130, 300],
      [utcDate(0), 150, 360],
    ]
  }
  if (name === "modelregistry_analytics_pages") {
    return [
      ["/", "/", 40],
      ["/models/[id]", "/models/gpt-5", 25],
      ["/models/[id]", "/models/gemini-pro", 20],
      [null, "/models/claude-x", 5],
      ["/pricing", "/pricing", 12],
      ["/about", "/about?utm=1", 6],
      ["/unknown/thing", "/unknown/thing", 3],
      ["/analytics", "/analytics", 2],
    ]
  }
  if (name === "modelregistry_analytics_sources") {
    return [
      ["http://www.google.com", "direct clean-up", 0],
      ["$direct", "$direct", 10],
      ["www.google.com", "https://www.google.com/search", 6],
      ["google.com", "https://google.com/", 2],
      ["modelregistry.tirup.in", "https://modelregistry.tirup.in/models/x", 9],
      ["news.ycombinator.com", "https://news.ycombinator.com/item?id=1", 3],
      ["example.com", "https://example.com/", 4],
      ["l.instagram.com", "https://l.instagram.com/", 1],
    ]
  }
  if (name === "modelregistry_analytics_events") {
    return [
      ["$pageview", 100],
      ["model_viewed", 15],
      ["custom_event", 12],
      ["compare_viewed", 9],
      ["content_copied", 7],
      ["best_viewed", 6],
      ["waitlist_signup", 4],
      ["share_card_downloaded", 2],
      ["model_suggestion_prepared", 1],
    ]
  }
  return []
}

function loadQueryModule() {
  const source = read("lib/posthog-query.ts")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const mod = { exports: {} }
  const context = vm.createContext({
    module: mod,
    exports: mod.exports,
    console,
    process,
    URL,
    URLSearchParams,
    AbortSignal,
    setTimeout,
    clearTimeout,
    fetch: (url, init) => mockFetch(url, init),
    require: (spec) => {
      if (spec === "@/lib/env") return { readEnv: (name) => (env[name] ? env[name] : undefined) }
      if (spec === "@/lib/analytics") return { routeTemplate: analyticsLib.routeTemplate }
      if (spec === "@/lib/analytics-types") return analyticsTypes
      throw new Error(`unexpected import ${spec}`)
    },
  })
  vm.runInContext(output, context)
  return mod.exports
}

const query = loadQueryModule()

/* 3. Credentials and host ---------------------------------------------- */
console.log("Reader configuration")
check("the reader is inert without both secrets", query.isPostHogQueryConfigured() === false)
check("app host derives from US ingest host", (() => {
  env.NEXT_PUBLIC_POSTHOG_HOST = "https://us.i.posthog.com"
  return query.posthogAppHost() === "https://us.posthog.com"
})())
check("app host derives from EU ingest host", (() => {
  env.NEXT_PUBLIC_POSTHOG_HOST = "https://eu.i.posthog.com"
  return query.posthogAppHost() === "https://eu.posthog.com"
})())
check("explicit app host override wins", (() => {
  env.POSTHOG_API_HOST = "https://posthog.internal.example"
  const ok = query.posthogAppHost() === "https://posthog.internal.example"
  delete env.POSTHOG_API_HOST
  return ok
})())

/* 4. Parsing a successful query ---------------------------------------- */
async function run() {
  console.log("Queries and row normalisation")
  env.NEXT_PUBLIC_POSTHOG_HOST = "https://us.i.posthog.com"
  try {
    await query.fetchPostHogAnalytics("7d")
    check("unconfigured reader rejects", false, "expected a rejection")
  } catch (error) {
    check("missing secrets reject before any request", error.status === 503 && calls.length === 0, `status ${error.status}`)
  }

  env.POSTHOG_PERSONAL_API_KEY = "phx_test_secret_key"
  env.POSTHOG_PROJECT_ID = "424242"
  const payload = await query.fetchPostHogAnalytics("30d")
  check("payload reports ok and its range", payload.ok === true && payload.range === "30d" && payload.days === 30)
  check("five HogQL queries run per payload", calls.length === 5, `${calls.length} calls`)
  check(
    "requests use the project path and bearer personal key",
    calls.every((call) => call.url === "https://us.posthog.com/api/projects/424242/query/") &&
      calls.every((call) => call.init.headers.Authorization === "Bearer phx_test_secret_key") &&
      calls.every((call) => !call.url.includes("phx_")),
  )
  check(
    "queries are HogQL with named logs and bound day windows",
    calls.every((call) => {
      const body = JSON.parse(call.init.body)
      return body.query?.kind === "HogQLQuery" && typeof body.name === "string" && /INTERVAL \d+ DAY/.test(body.query.query)
    }),
  )
  check(
    "totals split current and previous windows",
    payload.totals.visitors.value === 120 &&
      payload.totals.visitors.previous === 100 &&
      payload.totals.pageviews.value === 300 &&
      payload.totals.pageviews.previous === 250 &&
      payload.totals.sessions.value === 180 &&
      payload.totals.sessions.previous === 150,
  )
  check("the series holds one point per UTC day", payload.series.length === 30)
  const first = payload.series[0]
  const last = payload.series[29]
  check("missing days are zero-filled and today is last", first.visitors === 0 && last.visitors === 150 && last.pageviews === 360)
  check("present days map month and day", payload.series[23].date === utcDate(6) && payload.series[23].visitors === 110)

  check(
    "pages merge route templates, clean query strings and ignore empty routes",
    payload.pages[0].route === "/models/[id]" &&
      payload.pages[0].views === 50 &&
      payload.pages[0].label === "Model pages" &&
      payload.pages[0].href === "/models",
  )
  const home = payload.pages.find((row) => row.route === "/")
  const about = payload.pages.find((row) => row.route === "/about")
  const unknown = payload.pages.find((row) => row.route === "/unknown/thing")
  const analyticsRow = payload.pages.find((row) => row.route === "/analytics")
  check("known routes link to themselves", home?.href === "/" && about?.href === "/about" && analyticsRow?.href === "/analytics")
  check("unknown routes stay listed without a link", unknown?.label === "Unknown / Thing" && unknown?.href === undefined)
  check("pages are ordered by views and capped at six", payload.pages.length === 6 && payload.pages[1].route === "/")
  check("no page row exposes a visitor id or query string", !JSON.stringify(payload.pages).includes("utm"))

  check(
    "referrers map domains, merge google hosts, name instagram and remove self referrals",
    payload.sources.length === 5 &&
      payload.sources[0].name === "Direct" &&
      payload.sources[0].views === 10 &&
      payload.sources[1].name === "Google" &&
      payload.sources[1].views === 8 &&
      payload.sources[2].name === "example.com" &&
      payload.sources[3].name === "Hacker News" &&
      payload.sources[4].name === "Instagram" &&
      !payload.sources.some((row) => row.name.includes("tirup")),
  )
  check(
    "events keep only documented registry events, with known labels and a cap of five",
    payload.events.length === 5 &&
      payload.events[0].event === "model_viewed" &&
      payload.events[0].label === "Model views" &&
      payload.events[1].event === "compare_viewed" &&
      payload.events[4].event === "waitlist_signup" &&
      payload.events[4].label === "Waitlist signups" &&
      !payload.events.some((row) => row.event === "custom_event" || row.event.startsWith("$")),
  )

  /* 5. Cache and failures ---------------------------------------------- */
  console.log("Caching and failure handling")
  const callsAfterSuccess = calls.length
  const cached = await query.fetchPostHogAnalytics("30d")
  check("a fresh response is served from memory", cached === payload && calls.length === callsAfterSuccess)

  mode = "429"
  try {
    await query.fetchPostHogAnalytics("7d")
    check("rate limits reject", false, "expected 429")
  } catch (error) {
    check("rate limits surface as a 429 reader error", error instanceof query.PostHogQueryError && error.status === 429)
  }
  const callsAfter429 = calls.length

  mode = "timeout"
  try {
    await query.fetchPostHogAnalytics("7d")
    check("timeouts reject", false, "expected timeout")
  } catch (error) {
    check("timeouts surface as a 504 reader error", error instanceof query.PostHogQueryError && error.status === 504)
  }

  mode = "malformed"
  try {
    await query.fetchPostHogAnalytics("90d")
    check("malformed responses reject", false, "expected malformed rejection")
  } catch (error) {
    check("malformed responses surface as a 502 reader error", error instanceof query.PostHogQueryError && error.status === 502)
  }

  mode = "ok"
  const fresh = await query.fetchPostHogAnalytics("7d")
  check("failed ranges are never cached", fresh.ok === true && calls.length > callsAfter429 + 5)
  const callsAfterFresh = calls.length
  await query.fetchPostHogAnalytics("7d")
  check("a recovered range is cached afterwards", calls.length === callsAfterFresh)

  console.log("Guardrail wiring")
  const route = read("app/api/analytics/route.ts")
  check("the API route rejects unknown ranges before reading secrets", route.indexOf("isAnalyticsRange(range)") < route.indexOf("isPostHogQueryConfigured()"))
  check("the API route logs no key or upstream body", !/console\.error\([^)]*(key|body|error\.message)/i.test(route))

  if (failures) {
    console.error(`\n❌ analytics page tests failed: ${failures}.`)
    process.exit(1)
  }
  console.log("\n✔ Analytics reader, formatting and cache behave as specified.")
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
