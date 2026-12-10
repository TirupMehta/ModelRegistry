const fs = require("fs")
const path = require("path")
const ts = require("typescript")
const vm = require("vm")

console.log("🔗 Verifying site-wide link & data integrity...")

function loadTsModule(relPath, registry = {}) {
  const fullPath = path.resolve(__dirname, relPath)
  const source = fs.readFileSync(fullPath, "utf8")
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText

  const mod = { exports: {} }
  const ctx = vm.createContext({
    module: mod,
    exports: mod.exports,
    console,
    // lib/site.ts reads NEXT_PUBLIC_SITE_URL at module scope.
    process,
    require: (spec) => {
      // Lib modules import the dataset with relative or @/-aliased paths that
      // plain node cannot resolve - serve the already-loaded modules instead.
      if (spec in registry) return registry[spec]
      // A relative import resolves against the module being loaded, not against
      // this script. Without this, lib/seo.ts importing ./site looks for
      // scripts/site.ts.
      if (spec.startsWith(".")) {
        const target = path.resolve(path.dirname(fullPath), spec)
        for (const candidate of [target, `${target}.ts`, `${target}.tsx`]) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return loadTsModule(candidate, registry)
        }
      }
      return require(spec)
    },
  })
  vm.runInContext(transpiled, ctx)
  return mod.exports
}

const { modelsData } = loadTsModule("../data/models.ts")
const { companies } = loadTsModule("../data/companies.ts")
const datasetRegistry = {
  "../data/models": { modelsData },
  "@/data/models": { modelsData },
  "../data/companies": { companies },
  "@/data/companies": { companies },
}
const { leaderboardSpotlights } = loadTsModule("../data/leaderboard.ts")
const { resolveCompanyFallback } = loadTsModule("../lib/model-fallback.ts")
const { formatPrice, safeJsonLd } = loadTsModule("../lib/utils.ts")

const failures = []
function check(label, actual, expected) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) {
    console.log(`  ok: '${label}' -> ${a}`)
  } else {
    console.error(`  FAIL: '${label}' -> ${a} (expected ${e})`)
    failures.push(label)
  }
}

// 1. Every README /models/:id link must resolve to a real entry.
const readme = fs.readFileSync(path.resolve(__dirname, "../README.md"), "utf8")
const readmeModelIds = Array.from(readme.matchAll(/\/models\/([a-z0-9-]+)/g)).map((m) => m[1])
const knownIds = new Set(modelsData.map((m) => m.id))
const dangling = readmeModelIds.filter((id) => !knownIds.has(id))
check("readme-model-links-resolve", dangling, [])

// 2. Every lab must render on /companies: flagship present + latest slot resolvable
//    with the exact find-first semantics the pages use.
for (const companyId of Object.keys(companies)) {
  const flagship = modelsData.find((m) => m.companyId === companyId && m.isCompanyFlagship)
  check(`lab-${companyId}-has-flagship`, Boolean(flagship), true)
  const nonFlagships = modelsData.filter((m) => m.companyId === companyId && m.id !== flagship?.id)
  const latestDrop = nonFlagships.find((m) => m.isLatestCheckpoint)
  const fallback = [...nonFlagships].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))[0]
  // Single-model labs legitimately have no second slot (/companies shows a
  // fallback note); multi-model labs must always resolve one.
  check(
    `lab-${companyId}-second-slot`,
    nonFlagships.length === 0 || Boolean(latestDrop ?? fallback),
    true
  )
}

// 3. Company keys must be URL-safe slugs (they become /companies/:id paths).
for (const companyId of Object.keys(companies)) {
  check(`lab-slug-${companyId}`, /^[a-z0-9-]+$/.test(companyId), true)
}

// 4. Leaderboard spotlights must all resolve (redundant with validator, cheap).
for (const [section, ids] of Object.entries(leaderboardSpotlights)) {
  ids.forEach((id) => check(`spotlight-${section}-${id}`, knownIds.has(id), true))
}

// 5. Retired slugs must resolve to the lab FLAGSHIP, never to a newer
//    sibling from another modality (regression guard for visual models).
const openai = modelsData.filter((m) => m.companyId === "openai")
const openaiFlagshipId = openai.find((m) => m.isCompanyFlagship)?.id
const openaiNewest = [...openai].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))[0]
if (openaiNewest && !openaiNewest.isCompanyFlagship) {
  const resolved = resolveCompanyFallback("openai-astra", modelsData)
  check("fallback-prefers-flagship-over-newest", resolved?.id, openaiFlagshipId)
} else {
  console.log("  skip: fallback-flagship guard (newest is flagship, covered by test-fallback.js)")
}

// 6. formatPrice contract across billing units.
check("price-token", formatPrice({ pricing: { input: 10, output: 50 } }), "$10 in / $50 out")
check(
  "price-token-open",
  formatPrice({ pricing: { input: 0.05, output: 0.15 }, openWeights: true }),
  "$0.05 in / $0.15 out (Open)"
)
check(
  "price-per-second",
  formatPrice({ pricing: { input: 0.084, output: 0.084 }, pricingUnit: "per second" }),
  "$0.084 per second"
)
check(
  "price-per-second-split",
  formatPrice({ pricing: { input: 0.2, output: 0.4 }, pricingUnit: "per second" }),
  "$0.2 in / $0.4 per second"
)

// 7. safeJsonLd must neutralize script breakouts without changing other output.
check("jsonld-escapes-script", safeJsonLd({ a: "</script><script>" }), '{"a":"\\u003c/script>\\u003cscript>"}')
check("jsonld-passthrough", safeJsonLd({ a: "plain & <b>?</b>" }).includes("\\u003c"), true)

// 8. /docs must document every category present in the dataset (drift guard).
const docsSource = fs.readFileSync(path.resolve(__dirname, "../app/docs/page.tsx"), "utf8")
const categories = Array.from(new Set(modelsData.map((m) => m.category)))
const missing = categories.filter((c) => !docsSource.includes(c))
check("docs-covers-all-categories", missing, [])

// 9. OG card params must resolve: every model id and lab id is a valid ?model= / ?lab=.
check("og-model-ids-valid", modelsData.every((m) => knownIds.has(m.id)), true)
check("og-lab-ids-valid", Object.keys(companies).every((id) => Boolean(companies[id])), true)

// 10. Agent prompts: single-sourced, synced, fence-safe.
//
// Link presence is verified by parsing every URL-like token and comparing
// origins exactly. A bare substring check would also accept an attacker
// shape like `https://evil.example/?https://github.com/...`, so it must
// never be used as a URL allowlist here.
const REPO_URL = "https://github.com/TirupMehta/ModelRegistry"
const SITE_DOCS_URL = "https://modelregistry.tirup.in/docs"
function mentionsSiteUrl(text, expectedUrl) {
  const expected = new URL(expectedUrl)
  const candidates = text.match(/https?:\/\/[^\s"'`<>()]+/g) || []
  return candidates.some((candidate) => {
    try {
      const parsed = new URL(candidate.replace(/[.,;:!?]+$/, ""))
      return (
        parsed.protocol === expected.protocol &&
        parsed.host === expected.host &&
        parsed.href.startsWith(expected.href)
      )
    } catch {
      return false
    }
  })
}
const { buildContributePrompt, API_USE_PROMPT, CONTRIBUTE_PROMPT_VERSION } =
  loadTsModule("../lib/agent-prompts.ts", datasetRegistry)
const contributePrompt = buildContributePrompt()
check("prompt-has-version", typeof CONTRIBUTE_PROMPT_VERSION === "string" && CONTRIBUTE_PROMPT_VERSION.length > 0, true)
check("prompt-no-fence-breakout", contributePrompt.includes("```"), false)
check("prompt-lists-all-labs", Object.keys(companies).every((id) => contributePrompt.includes(id)), true)
check("prompt-links-repo", mentionsSiteUrl(contributePrompt, REPO_URL), true)
check("api-prompt-links-docs", mentionsSiteUrl(API_USE_PROMPT, SITE_DOCS_URL), true)
check(
  "readme-prompt-synced",
  readme.includes(`(${CONTRIBUTE_PROMPT_VERSION})`) &&
    mentionsSiteUrl(readme, REPO_URL) &&
    readme.includes("CONTRIBUTE_PROMPT_START"),
  true
)
const docsSrc = fs.readFileSync(path.resolve(__dirname, "../app/docs/page.tsx"), "utf8")
check("docs-uses-prompt-source", docsSrc.includes("lib/agent-prompts"), true)
const headerSrc = [
  "../components/header.tsx",
  "../components/header-prompt.tsx",
]
  .map((f) => fs.readFileSync(path.resolve(__dirname, f), "utf8"))
  .join("\n")
check("header-fetches-prompt", headerSrc.includes("/api/agent-prompt"), true)
const promptRouteSrc = fs.readFileSync(path.resolve(__dirname, "../app/api/agent-prompt/route.ts"), "utf8")
check("prompt-route-single-sourced", promptRouteSrc.includes("lib/agent-prompts"), true)

// data/benchmarks.ts is generated from the independent records and the lab
// figures, and the IRT fit reads it. Every automated refresh in December left
// it behind, so the store kept publishing older dates beside fresher values.
// The generator has its own --check; the suite runs it so a data edit cannot
// ship without regenerating the store. It costs one script run.
const storeCheck = require("child_process").spawnSync(
  process.execPath,
  [path.resolve(__dirname, "build-benchmarks.mjs"), "--check"],
  { encoding: "utf8" },
)
if (storeCheck.status !== 0) {
  console.error((storeCheck.stdout || "").trim())
  console.error((storeCheck.stderr || "").trim())
}
check("generated-benchmark-store-current", storeCheck.status === 0, true)

if (failures.length > 0) {
  console.error(`\n❌ Site integrity failed with ${failures.length} mismatch(es).`)
  process.exit(1)
}
console.log("\n✔ Site integrity verified.")
