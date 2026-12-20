// Agent-readiness contract tests (static, no server required).
//
// Covers the machine-facing surface that Ora-style audits check:
// content negotiation, Markdown recovery on 404, JSON API errors, rate-limit
// header publication, OpenAPI self-description, Organization trust fields,
// agent instructions, and the trust-anchor pages.
//
// Run with `pnpm test`. Live behaviour is covered by scripts/test-routes.js
// against a real production build.
const fs = require("fs")
const path = require("path")
const ts = require("typescript")
const vm = require("vm")

console.log("🤖 Verifying agent-readiness contracts...")

// Repo modules that a stub map does not list are resolved and loaded on demand, so a
// new import in lib/ or data/ never breaks this test. The stub maps below only need to
// name what must be replaced (network code, for example), not everything that is used.
const moduleCache = new Map()
function resolveRepoModule(fromFile, spec) {
  const base = spec.startsWith("@/") ? path.resolve(__dirname, "..", spec.slice(2)) : path.resolve(path.dirname(fromFile), spec)
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  return null
}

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
    require: (spec) => {
      if (spec in registry) return registry[spec]
      if (spec.startsWith("@/") || spec.startsWith(".")) {
        const file = resolveRepoModule(fullPath, spec)
        if (file) {
          if (!moduleCache.has(file)) moduleCache.set(file, loadTsModule(file, registry))
          return moduleCache.get(file)
        }
      }
      return require(spec)
    },
    console,
    URL,
    // lib/site.ts reads NEXT_PUBLIC_SITE_URL at module scope.
    process,
  })
  vm.runInContext(transpiled, ctx)
  return mod.exports
}

const { modelsData } = loadTsModule("../data/models.ts")
const { companies } = loadTsModule("../data/companies.ts")
const { datasetRevision } = loadTsModule("../data/revision.ts")
const site = loadTsModule("../lib/site.ts")
const utils = loadTsModule("../lib/utils.ts")

const registry = {
  "../data/models": { modelsData },
  "@/data/models": { modelsData },
  "../data/companies": { companies },
  "@/data/companies": { companies },
  "../data/revision": { datasetRevision },
  "@/data/revision": { datasetRevision },
  "../site": site,
  "@/lib/site": site,
  "../utils": utils,
  "@/lib/utils": utils,
  // lib/markdown imports only the static repo URL from lib/github; the stub
  // keeps the markdown registry loadable without network code.
  "@/public/verify/manifest.json": JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "../public/verify/manifest.json"), "utf8")
  ),
  "../github": { REPO_URL: "https://github.com/TirupMehta/ModelRegistry" },
  "@/lib/github": { REPO_URL: "https://github.com/TirupMehta/ModelRegistry" },
}

const benchmarks = loadTsModule("../lib/benchmarks.ts", registry)
const currency = loadTsModule("../lib/currency.ts", registry)
const leaderboards = loadTsModule("../lib/leaderboards.ts", {
  ...registry,
  "./benchmarks": benchmarks,
  "./currency": currency,
  "../lib/benchmarks": benchmarks,
  "../lib/currency": currency,
  "@/lib/benchmarks": benchmarks,
  "@/lib/currency": currency,
})
const standing = loadTsModule("../lib/standing.ts", {
  ...registry,
  "./leaderboards": leaderboards,
  "../lib/leaderboards": leaderboards,
  "@/lib/leaderboards": leaderboards,
})
const seo = loadTsModule("../lib/seo.ts", {
  ...registry,
  "./benchmarks": benchmarks,
  "./currency": currency,
  "../lib/benchmarks": benchmarks,
  "../lib/currency": currency,
  "@/lib/benchmarks": benchmarks,
  "@/lib/currency": currency,
})
const independentData = loadTsModule("../data/independent-benchmarks.ts")
const independent = loadTsModule("../lib/independent.ts", {
  ...registry,
  "@/data/independent-benchmarks": independentData,
  "./currency": currency,
  "./benchmarks": benchmarks,
  "./leaderboards": leaderboards,
  "./standing": standing,
  "@/lib/currency": currency,
  "@/lib/benchmarks": benchmarks,
  "@/lib/leaderboards": leaderboards,
  "@/lib/standing": standing,
})
const best = loadTsModule("../lib/best.ts", {
  ...registry,
  "./currency": currency,
  "./leaderboards": leaderboards,
  "./seo": seo,
  "./independent": independent,
  "@/lib/currency": currency,
  "@/lib/leaderboards": leaderboards,
  "@/lib/seo": seo,
  "@/lib/independent": independent,
})

// Extend the shared registry so downstream modules (markdown) can resolve them.
Object.assign(registry, {
  "./benchmarks": benchmarks,
  "./currency": currency,
  "./leaderboards": leaderboards,
  "./standing": standing,
  "./seo": seo,
  "./best": best,
  "../lib/benchmarks": benchmarks,
  "../lib/currency": currency,
  "../lib/leaderboards": leaderboards,
  "../lib/standing": standing,
  "../lib/seo": seo,
  "@/lib/benchmarks": benchmarks,
  "@/lib/currency": currency,
  "@/lib/leaderboards": leaderboards,
  "@/lib/standing": standing,
  "@/lib/seo": seo,
  "@/lib/best": best,
  "./independent": independent,
  "@/lib/independent": independent,
})

const { prefersMarkdown } = loadTsModule("../lib/content-negotiation.ts")
const { renderMarkdown } = loadTsModule("../lib/markdown.ts", registry)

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
function checkTrue(label, condition, detail = "") {
  if (condition) {
    console.log(`  ok: '${label}'${detail ? ` (${detail})` : ""}`)
  } else {
    console.error(`  FAIL: '${label}'${detail ? ` (${detail})` : ""}`)
    failures.push(label)
  }
}

// 1. Accept negotiation: Markdown only when it is at least as preferred as HTML.
check("accept-md", prefersMarkdown("text/markdown"), true)
check("accept-md-tie", prefersMarkdown("text/markdown, text/html;q=0.9"), true)
check("accept-md-lower", prefersMarkdown("text/markdown;q=0.5, text/html;q=0.9"), false)
check("accept-html", prefersMarkdown("text/html,application/xhtml+xml,*/*;q=0.8"), false)
check("accept-none", prefersMarkdown(null), false)
check("accept-empty", prefersMarkdown(""), false)

// 2. Markdown documents: real routes render, unknown routes 404 with recovery.
const home = renderMarkdown("/")
check("md-home-status", home.status, 200)
checkTrue("md-home-nonempty", home.body.length > 500, `${home.body.length} chars`)
checkTrue("md-home-title", home.body.startsWith("# ModelRegistry"))
checkTrue("md-home-when-to-use", home.body.includes("When to use ModelRegistry"))
checkTrue("md-home-api-link", home.body.includes(`${site.SITE_URL}/api/v1/models`))

const docs = renderMarkdown("/docs")
check("md-docs-status", docs.status, 200)
checkTrue("md-docs-endpoints", docs.body.includes("/api/v1/changes") && docs.body.includes("/api/markdown"))
checkTrue("md-docs-error-contract", docs.body.includes("model_not_found") && docs.body.includes("Retry-After"))
// `.md` URL variant resolves to the same document, llms.txt directive near
// the top, and the pages the llms.txt .md links point at all render.
check("md-docs-md-status", renderMarkdown("/docs.md").status, 200)
checkTrue("md-docs-md-same-body", renderMarkdown("/docs.md").body === docs.body)
checkTrue("md-docs-llms-near-top", docs.body.slice(0, 400).includes("/llms.txt"))
check("md-best-task-status", renderMarkdown("/best/coding").status, 200)
checkTrue("md-best-task-content", renderMarkdown("/best/coding").body.includes("coding"))
checkTrue("md-best-index-lists-specialist-boards", renderMarkdown("/best").body.includes("Specialist boards"))
for (const slug of ["voice", "video", "decisions"]) {
  const doc = renderMarkdown(`/best/${slug}`)
  check(`md-best-${slug}-status`, doc.status, 200)
  checkTrue(
    `md-best-${slug}-content`,
    doc.body.includes("## Ranking") && doc.body.includes("Source:") && doc.body.includes("Evaluator notes:"),
  )
}
check("md-insights-status", renderMarkdown("/insights").status, 200)
check("md-insights-cost-status", renderMarkdown("/insights/cost-of-intelligence").status, 200)
check("md-insights-claims-status", renderMarkdown("/insights/lab-claims-vs-independent").status, 200)
check("md-compare-index-status", renderMarkdown("/compare").status, 200)

const flagship = modelsData.find((m) => m.isCompanyFlagship)
const modelDoc = renderMarkdown(`/models/${flagship.id}`)
check("md-model-status", modelDoc.status, 200)
checkTrue("md-model-name", modelDoc.body.includes(flagship.name))
checkTrue("md-model-verification", modelDoc.body.includes(`${flagship.sources.length} primary source`))

const labId = Object.keys(companies)[0]
const labDoc = renderMarkdown(`/companies/${labId}`)
check("md-lab-status", labDoc.status, 200)
checkTrue("md-lab-name", labDoc.body.includes(companies[labId].name))

for (const route of ["/contact", "/privacy", "/terms", "/about", "/methodology", "/pricing", "/changelog", "/flagships", "/companies", "/cli", "/open-source"]) {
  const doc = renderMarkdown(route)
  checkTrue(`md-${route}-200`, doc.status === 200 && doc.body.length > 300, `${doc.body.length} chars`)
}

const missing = renderMarkdown("/__ora-404-probe-js7krwol")
check("md-404-status", missing.status, 404)
checkTrue("md-404-length", missing.body.length >= 20, `${missing.body.length} chars`)
checkTrue("md-404-docs", missing.body.includes(`${site.SITE_URL}/docs`))
checkTrue("md-404-sitemap", missing.body.includes(`${site.SITE_URL}/sitemap.xml`))
checkTrue("md-404-llms", missing.body.includes(`${site.SITE_URL}/llms.txt`))
check("md-unknown-model-404", renderMarkdown("/models/does-not-exist").status, 404)
check("md-unknown-lab-404", renderMarkdown("/companies/does-not-exist").status, 404)

// Trailing slashes must not change the answer.
check("md-trailing-slash", renderMarkdown("/docs/").status, 200)

// 3. Middleware: Markdown rewrite must be evaluated before the curl shortcut.
const middleware = fs.readFileSync(path.resolve(__dirname, "../middleware.ts"), "utf8")
checkTrue("middleware-markdown", middleware.includes("/api/markdown"))
checkTrue(
  "middleware-markdown-before-curl",
  middleware.indexOf("prefersMarkdown(") >= 0 &&
    middleware.indexOf("prefersMarkdown(") < middleware.indexOf('includes("curl")')
)
// An explicit text/html request must never be answered with the CLI table.
checkTrue("middleware-html-wins-over-curl", middleware.includes("prefersHtml") && middleware.includes("!prefersHtml"))

// 4. JSON error contract: shared helper + catch-all API route.
const apiErrors = fs.readFileSync(path.resolve(__dirname, "../lib/api-errors.ts"), "utf8")
for (const token of ["code", "hint", "docs", "route_not_found", "method_not_allowed"]) {
  checkTrue(`api-error-src-${token}`, apiErrors.includes(token))
}
const catchAll = fs.readFileSync(path.resolve(__dirname, "../app/api/[...path]/route.ts"), "utf8")
checkTrue("api-catchall-json", catchAll.includes("apiError") && catchAll.includes("route_not_found"))
checkTrue("api-root-json", fs.existsSync(path.resolve(__dirname, "../app/api/route.ts")))

// 5. OpenAPI: every operation self-describing, typed, and error-typed.
const openapiPath = path.resolve(__dirname, "../public/openapi.json")
const openapi = JSON.parse(fs.readFileSync(openapiPath, "utf8"))
const operations = []
for (const [routePath, methods] of Object.entries(openapi.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    operations.push({ routePath, method, operation })
  }
}
checkTrue("openapi-operations", operations.length >= 10, `${operations.length} operations`)

const operationIds = operations.map(({ operation }) => operation.operationId)
checkTrue("openapi-operation-ids-present", operationIds.every((id) => typeof id === "string" && id.length > 0))
checkTrue("openapi-operation-ids-unique", new Set(operationIds).size === operationIds.length)
checkTrue(
  "openapi-descriptions",
  operations.every(({ operation }) => typeof operation.description === "string" && operation.description.length > 40)
)

function schemaRefFor(response) {
  if (!response) return null
  if (response.$ref) {
    const name = response.$ref.split("/").pop()
    return openapi.components.responses[name]
  }
  return response
}

const typingProblems = operations.filter(({ operation }) => {
  const ok = responseSchemaTypes(operation.responses?.["200"])
  return !ok
})
checkTrue(
  "openapi-typed-200s",
  typingProblems.length === 0,
  `${operations.length - typingProblems.length}/${operations.length} typed`
)

function responseSchemaTypes(response) {
  const resolved = schemaRefFor(response)
  const content = resolved?.content
  if (!content) return false
  return Object.values(content).every((media) => {
    if (!media || !media.schema) return false
    // Typed = a $ref to a component schema, or an explicit type.
    return Boolean(media.schema.$ref || media.schema.type)
  })
}

const errorResponses = operations.flatMap(({ operation, routePath, method }) =>
  Object.entries(operation.responses ?? {})
    .filter(([status]) => Number(status) >= 400)
    .map(([status, response]) => ({ routePath, method, status, response }))
)
checkTrue("openapi-error-responses", errorResponses.length > 0, `${errorResponses.length} documented`)
checkTrue(
  "openapi-errors-typed",
  errorResponses.every(({ response }) => {
    const resolved = schemaRefFor(response)
    const content = resolved?.content
    if (!content || Object.keys(content).length === 0) return true
    // Non-JSON errors (the Markdown 404 body) are legitimately not ErrorResponse.
    const json = content["application/json"]
    if (!json) return true
    return Boolean(json.schema && json.schema.$ref && json.schema.$ref.endsWith("/ErrorResponse"))
  })
)
checkTrue("openapi-error-schema", Boolean(openapi.components.schemas.ErrorResponse))
checkTrue(
  "openapi-error-codes",
  Array.isArray(openapi.components.schemas.ErrorResponse.properties.code.enum) &&
    openapi.components.schemas.ErrorResponse.properties.code.enum.includes("route_not_found")
)

// Rate-limit headers documented and advertised on the main list endpoint.
checkTrue("openapi-rate-limit-header", Boolean(openapi.components.headers.RateLimit))
checkTrue(
  "openapi-list-rate-headers",
  Boolean(
    openapi.paths["/api/v1/models"].get.responses["200"].headers?.RateLimit &&
      openapi.paths["/api/v1/models"].get.responses["200"].headers?.["X-RateLimit-Limit"]
  )
)
checkTrue("openapi-429", Boolean(openapi.components.responses.TooManyRequests))
checkTrue(
  "openapi-429-retry-after",
  Boolean(openapi.components.responses.TooManyRequests.headers?.["Retry-After"])
)

// 6. Organization schema completeness (contactPoint + address).
const entities = fs.readFileSync(path.resolve(__dirname, "../lib/entities.ts"), "utf8")
checkTrue("org-contact-point", entities.includes("contactPoint") && entities.includes("ContactPoint"))
checkTrue("org-contact-type", entities.includes("contactType"))
checkTrue("org-contact-email", entities.includes("email: CONTACT_EMAIL"))
checkTrue("org-address", entities.includes("PostalAddress") && entities.includes("addressCountry"))
checkTrue("org-knows-about", entities.includes("knowsAbout") && entities.includes("keywords"))

// 6b. The published mailbox must appear on every surface that promises a way to
// reach the maintainer, and must not be an address only the HTML page knows.
const CONTACT_EMAIL = "modelregistry@tirup.in"
checkTrue("site-contact-email", fs.readFileSync(path.resolve(__dirname, "../lib/site.ts"), "utf8").includes(`export const CONTACT_EMAIL = "${CONTACT_EMAIL}"`))
for (const [name, file] of [
  ["contact", "../app/contact/page.tsx"],
  ["privacy", "../app/privacy/page.tsx"],
  ["terms", "../app/terms/page.tsx"],
  ["markdown", "../lib/markdown.ts"],
  ["skills", "../lib/skills.ts"],
  ["mcp", "../lib/mcp.ts"],
  ["llms", "../app/llms.txt/route.ts"],
  ["openapi", "../public/openapi.json"],
]) {
  const src = fs.readFileSync(path.resolve(__dirname, file), "utf8")
  checkTrue(
    `contact-email-in-${name}`,
    src.includes(CONTACT_EMAIL) || src.includes("CONTACT_EMAIL")
  )
}

// 7. Agent instructions: when-to-use lives in llms.txt and the skill.
const llms = fs.readFileSync(path.resolve(__dirname, "../app/llms.txt/route.ts"), "utf8")
for (const token of ["When to use ModelRegistry", "How an agent should call it", "text/markdown", "/openapi.json", "/contact", "/privacy", "/terms", "/open-source", "/api/mcp"]) {
  checkTrue(`llms-${token.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`, llms.includes(token))
}
// The llms.txt audit expects a Markdown file with an H1 and real links, not a
// list of bare URLs. Guard the generated shape, not just the prose.
checkTrue("llms-h1", llms.includes("# ModelRegistry") && llms.includes("## Start here"))
checkTrue("llms-blockquote", llms.includes("> An open, source linked registry"))
checkTrue("llms-markdown-links", llms.includes("[${label}](${url})") && llms.includes("link("))
checkTrue("llms-no-bare-url-list", !/^- [A-Za-z][^\n]*: https:\/\//m.test(llms))
const skills = fs.readFileSync(path.resolve(__dirname, "../lib/skills.ts"), "utf8")
checkTrue("skill-when-to-use", skills.includes("When to use this skill"))
checkTrue("skill-error-codes", skills.includes("model_not_found") && skills.includes("Retry-After"))
const skillsIndex = fs.readFileSync(path.resolve(__dirname, "../app/api/agent-skills/route.ts"), "utf8")
checkTrue("skills-index-when-to-use", /description:[\s\S]{0,200}Use when/.test(skillsIndex))

// 8. Trust anchors: contact and privacy exist, are linked, and are in the sitemap.
checkTrue("page-contact", fs.existsSync(path.resolve(__dirname, "../app/contact/page.tsx")))
checkTrue("page-privacy", fs.existsSync(path.resolve(__dirname, "../app/privacy/page.tsx")))
checkTrue("page-terms", fs.existsSync(path.resolve(__dirname, "../app/terms/page.tsx")))
const contactSrc = fs.readFileSync(path.resolve(__dirname, "../app/contact/page.tsx"), "utf8")
const privacySrc = fs.readFileSync(path.resolve(__dirname, "../app/privacy/page.tsx"), "utf8")
const termsSrc = fs.readFileSync(path.resolve(__dirname, "../app/terms/page.tsx"), "utf8")
checkTrue("contact-content-length", contactSrc.length > 2000, `${contactSrc.length} chars`)
checkTrue("privacy-content-length", privacySrc.length > 5000, `${privacySrc.length} chars`)
checkTrue("terms-content-length", termsSrc.length > 4000, `${termsSrc.length} chars`)
const sitemap = fs.readFileSync(path.resolve(__dirname, "../app/sitemap.ts"), "utf8")
checkTrue("sitemap-contact", sitemap.includes("/contact"))
checkTrue("sitemap-privacy", sitemap.includes("/privacy"))
checkTrue("sitemap-terms", sitemap.includes("/terms"))
const footer = fs.readFileSync(path.resolve(__dirname, "../components/footer.tsx"), "utf8")
checkTrue("footer-contact", footer.includes('href="/contact"'))
checkTrue("footer-privacy", footer.includes('href="/privacy"'))
checkTrue("footer-terms", footer.includes('href="/terms"'))
checkTrue("markdown-terms", fs.readFileSync(path.resolve(__dirname, "../lib/markdown.ts"), "utf8").includes('"/terms"'))
// Open-source page: existence, sitemap, and footer sync, same contract as the trust anchors.
checkTrue("page-open-source", fs.existsSync(path.resolve(__dirname, "../app/open-source/page.tsx")))
const openSourceSrc = fs.readFileSync(path.resolve(__dirname, "../app/open-source/page.tsx"), "utf8")
checkTrue("open-source-honest-fallback", openSourceSrc.includes("unavailable right now"))
checkTrue("sitemap-open-source", sitemap.includes("/open-source"))
checkTrue("footer-open-source", footer.includes('href="/open-source"'))
checkTrue("markdown-open-source", fs.readFileSync(path.resolve(__dirname, "../lib/markdown.ts"), "utf8").includes('"/open-source"'))
// GitHub webhook refresh: push events must actually clear the caches the page reads.
const refreshSrc = fs.readFileSync(path.resolve(__dirname, "../app/api/github-refresh/route.ts"), "utf8")
checkTrue("refresh-revalidates-page", refreshSrc.includes("revalidatePath") && refreshSrc.includes('"/open-source"'))
checkTrue("refresh-revalidates-tag", refreshSrc.includes("revalidateTag") && refreshSrc.includes('"github-repo"'))
checkTrue("repo-fetch-tagged", fs.readFileSync(path.resolve(__dirname, "../lib/github.ts"), "utf8").includes('tags: ["github-repo"]'))
// MCP server: tool logic and endpoint stay paired; the docs reference and openapi list it.
checkTrue("page-mcp-endpoint", fs.existsSync(path.resolve(__dirname, "../app/api/mcp/route.ts")))
checkTrue("mcp-tools-module", fs.existsSync(path.resolve(__dirname, "../lib/mcp.ts")))
const mcpToolsSrc = fs.readFileSync(path.resolve(__dirname, "../lib/mcp.ts"), "utf8")
for (const tool of ["list_models", "get_model", "list_labs", "get_changes", "get_health", "read_page_markdown"]) {
  checkTrue(`mcp-tool-${tool}`, mcpToolsSrc.includes(`name: "${tool}"`) || mcpToolsSrc.includes(`'${tool}'`))
}
checkTrue("mcp-resources-exported", mcpToolsSrc.includes("export const RESOURCE_LIST") && (mcpToolsSrc.includes("export function readResource") || mcpToolsSrc.includes("export async function readResource")))
checkTrue("mcp-landing-module", fs.existsSync(path.resolve(__dirname, "../lib/mcp-landing.ts")))
{
  // The MCP landing text is read by agents, so its dataset line must match the data exactly.
  const { mcpLandingMarkdown } = loadTsModule("../lib/mcp-landing.ts", registry)
  const landing = mcpLandingMarkdown()
  const expected = `${modelsData.length} models across ${Object.keys(companies).length} labs, revision ${datasetRevision.datasetVersion}`
  checkTrue("mcp-landing-dataset-line-current", landing.includes(expected), `expected "${expected}"`)
}
checkTrue("mcp-prompts-exported", mcpToolsSrc.includes("export const PROMPT_LIST") && mcpToolsSrc.includes("export function getPrompt"))
checkTrue("well-known-mcp", fs.existsSync(path.resolve(__dirname, "../app/.well-known/mcp/route.ts")))
checkTrue("mcp-md-rewrite", middleware.includes("/\\.md$/i"))
checkTrue("skill-md-root-route", fs.existsSync(path.resolve(__dirname, "../app/skill.md/route.ts")))
checkTrue("mcp-server-card-route", fs.existsSync(path.resolve(__dirname, "../app/.well-known/mcp/server-card.json/route.ts")))
checkTrue("agent-card-route", fs.existsSync(path.resolve(__dirname, "../app/.well-known/agent-card.json/route.ts")))
checkTrue("skills-legacy-index-route", fs.existsSync(path.resolve(__dirname, "../app/.well-known/skills/index.json/route.ts")))
checkTrue("mcp-alias-rewrite", fs.readFileSync(path.resolve(__dirname, "../next.config.mjs"), "utf8").includes('source: "/mcp"'))
checkTrue("llms-wellknown-rewrite", fs.readFileSync(path.resolve(__dirname, "../next.config.mjs"), "utf8").includes('source: "/.well-known/llms.txt"'))

// 9. Rate-limit headers are actually emitted by the server config.
const nextConfig = fs.readFileSync(path.resolve(__dirname, "../next.config.mjs"), "utf8")
checkTrue("config-rate-limit", nextConfig.includes("RateLimit") && nextConfig.includes("X-RateLimit-Limit"))
checkTrue("config-rate-limit-source", nextConfig.includes('source: "/api/:path*"'))

// 10. The docs page names the product and API in its title and heading.
const docsSrc = fs.readFileSync(path.resolve(__dirname, "../app/docs/page.tsx"), "utf8")
checkTrue("docs-title-product", /title:\s*(\{ absolute: )?"ModelRegistry API [Rr]eference/.test(docsSrc))
checkTrue("docs-h1-product", docsSrc.includes("ModelRegistry API Reference"))
checkTrue("docs-mcp-section", docsSrc.includes('id="mcp"') && docsSrc.includes("/api/mcp"))
const openapiFull = fs.readFileSync(path.resolve(__dirname, "../public/openapi.json"), "utf8")
checkTrue("openapi-mcp-path", openapiFull.includes("/api/mcp") && openapiFull.includes("mcpRpc"))

// 11. The new test runs from pnpm test.
const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8"))
checkTrue("pnpm-test-includes-agent-readiness", pkg.scripts.test.includes("test-agent-readiness.js"))

// 12. CLI: a real packaged client, documented where an agent will look.
const cliPkgPath = path.resolve(__dirname, "../cli/package.json")
checkTrue("cli-package-exists", fs.existsSync(cliPkgPath))
if (fs.existsSync(cliPkgPath)) {
  const cliPkg = JSON.parse(fs.readFileSync(cliPkgPath, "utf8"))
  checkTrue("cli-bin", cliPkg.bin?.modelregistry === "./index.mjs", JSON.stringify(cliPkg.bin))
  checkTrue("cli-not-private", cliPkg.private !== true)
  checkTrue("cli-zero-deps", !cliPkg.dependencies)
}
const cliEntry = path.resolve(__dirname, "../cli/index.mjs")
checkTrue("cli-entry-shebang", fs.existsSync(cliEntry) && fs.readFileSync(cliEntry, "utf8").startsWith("#!/usr/bin/env node"))
checkTrue("cli-package-test-script", pkg.scripts.test.includes("test-cli.js"))
checkTrue("cli-in-docs", docsSrc.includes("cli/index.mjs"))
checkTrue("cli-in-llms", llms.includes("Official CLI"))
checkTrue("page-cli", fs.existsSync(path.resolve(__dirname, "../app/cli/page.tsx")))
const cliPage = fs.readFileSync(path.resolve(__dirname, "../app/cli/page.tsx"), "utf8")
checkTrue("cli-page-title-product", /title:\s*"ModelRegistry CLI/.test(cliPage))
checkTrue("cli-page-software-schema", cliPage.includes("SoftwareSourceCode"))
checkTrue("sitemap-cli", sitemap.includes("/cli"))

// 13. Docs section navigation: a fixed side rail on wide screens, a
// sticky pill bar below that width. The rail must never move (no bouncing
// dot, no sticky release) and must never become a scroll container again:
// a contained vertical scroll strip beside the article swallowed every
// wheel event over it, so the page would not scroll there. Rows are
// compact with no internal scrolling; as a solid card it stays put at the
// footer instead of fading or drifting away.
const docsPagePath = path.resolve(__dirname, "../app/docs/page.tsx")
checkTrue("docs-page-exists", fs.existsSync(docsPagePath))
if (fs.existsSync(docsPagePath)) {
  const docsPage = fs.readFileSync(docsPagePath, "utf8")
  checkTrue("docs-nav-used", docsPage.includes("<DocsNav />"))
  checkTrue("docs-rail-no-scroll-trap", !docsPage.includes("overscroll-contain") && !docsPage.includes("overflow-y-auto"), "no vertical scroll trap anywhere on the docs page nav")
  checkTrue("docs-rail-lane", docsPage.includes("col-start-1") && docsPage.includes("grid-cols-[12rem"), "grid spacer holds the rail lane open")
}

const docsNavPath = path.resolve(__dirname, "../components/docs-nav.tsx")
checkTrue("docs-nav-exists", fs.existsSync(docsNavPath))
if (fs.existsSync(docsNavPath)) {
  const docsNavSrc = fs.readFileSync(docsNavPath, "utf8")
  checkTrue("docs-nav-fixed-rail", docsNavSrc.includes("fixed top-20") && docsNavSrc.includes("calc(50% - 39rem)"), "rail card is fixed in the lane below the site header, aligned with the container")
  checkTrue("docs-nav-no-vertical-scroll", !docsNavSrc.includes("overflow-y-auto") && !docsNavSrc.includes("overscroll-contain") && !docsNavSrc.includes("max-h-["), "rail fits without a scroll container; wheel always reaches the page")
  checkTrue("docs-nav-no-bounce", !docsNavSrc.includes("BounceSidebar"), "no bouncing dot: the active tick only changes color")
  checkTrue("docs-nav-title", docsNavSrc.includes("On this page") && docsNavSrc.includes('aria-label="Reference sections"'), "rail title and nav landmark")
  checkTrue("docs-nav-groups", docsNavSrc.includes("Examples and agents") && docsNavSrc.includes("GROUPS.flatMap"), "grouped index, spy derived from the same list")
  checkTrue("docs-nav-card-stays", docsNavSrc.includes('className="card p-3"') && !docsNavSrc.includes("pastFooter") && !docsNavSrc.includes("opacity-0"), "solid card panel; it stays visible at the footer instead of fading away")
  checkTrue("docs-nav-narrow-bar", docsNavSrc.includes("min-[1440px]:hidden") && docsNavSrc.includes("overflow-x-auto"), "pill bar only below rail width, horizontal scroll only")
}

// 14. Crawl policy. Content pages stay open to search and answer engines, but
// machine endpoints, the combinatorial /compare/ space and the crawler that
// re-rendered the site in bulk are kept out. The published comparison slugs are
// allowed back explicitly, and must match the sitemap: a blocked URL that is
// still advertised there is a Search Console error, not a crawl saving.
const robotsModule = loadTsModule("../app/robots.ts")
checkTrue("robots-generated", typeof robotsModule.default === "function")
const robots = typeof robotsModule.default === "function" ? robotsModule.default() : { rules: [] }
const ruleList = Array.isArray(robots.rules) ? robots.rules : [robots.rules]
const asList = (value) => (Array.isArray(value) ? value : value ? [value] : [])
const groupFor = (agent) =>
  ruleList.find((rule) => asList(rule.userAgent || "*").includes(agent)) || null
const everyone = groupFor("*")
const metaIndexer = groupFor("meta-webindexer")
const allow = asList(everyone?.allow)
const disallow = asList(everyone?.disallow)
checkTrue("robots-meta-webindexer-blocked", Boolean(metaIndexer) && asList(metaIndexer.disallow).includes("/"))
checkTrue("robots-api-not-crawled", disallow.includes("/api/"))
checkTrue("robots-share-image-allowed", allow.includes("/api/og"), "link-preview crawlers must be able to fetch /api/og")
checkTrue("robots-data-not-crawled", disallow.includes("/data/"))
checkTrue("robots-ingest-not-crawled", disallow.includes("/ingest/"))
checkTrue("robots-model-pages-crawled", allow.includes("/"))
checkTrue("robots-no-zero-crawl-delay", ruleList.every((rule) => !rule.crawlDelay || Number(rule.crawlDelay) > 0))
checkTrue("robots-sitemap-listed", /^https:\/\//.test(String(robots.sitemap)))
checkTrue("robots-compare-space-blocked", disallow.includes("/compare/"))
{
  const sitemapModule = loadTsModule("../app/sitemap.ts")
  const sitemap = typeof sitemapModule.default === "function" ? sitemapModule.default() : []
  const comparePaths = sitemap
    .map((entry) => new URL(entry.url).pathname)
    .filter((pathname) => pathname.startsWith("/compare/"))
  checkTrue("robots-compare-published-listed", comparePaths.length > 0, `${comparePaths.length} published pairs`)
  const unlisted = comparePaths.filter((pathname) => !allow.includes(pathname))
  checkTrue("robots-compare-published-allowed", unlisted.length === 0, unlisted.slice(0, 3).join(", "))
  const stale = allow.filter((pathname) => pathname.startsWith("/compare/") && !comparePaths.includes(pathname))
  checkTrue("robots-compare-allow-matches-sitemap", stale.length === 0, stale.slice(0, 3).join(", "))
}

// 15. Security surface: the webhook fails closed, the CSP is published, the
// favicon is a real icon file, and the large generated documents carry the
// shared validator so a poller is not billed the whole body again.
const webhookSrc = fs.readFileSync(path.resolve(__dirname, "../app/api/github-refresh/route.ts"), "utf8")
checkTrue("webhook-fails-closed", webhookSrc.includes("webhook_not_configured") && /if \(!secret\)/.test(webhookSrc))
const nextConfigSrc = fs.readFileSync(path.resolve(__dirname, "../next.config.mjs"), "utf8")
checkTrue("csp-published", nextConfigSrc.includes("Content-Security-Policy-Report-Only"))
checkTrue("favicon-ico", fs.existsSync(path.resolve(__dirname, "../app/favicon.ico")))
const middlewareSrc = fs.readFileSync(path.resolve(__dirname, "../middleware.ts"), "utf8")
checkTrue(
  "mirror-host-redirected",
  middlewareSrc.includes('"modelregistry.vercel.app"') && middlewareSrc.includes("CANONICAL_HOST"),
)
checkTrue(
  "env-example-documents-webhook-secret",
  fs.readFileSync(path.resolve(__dirname, "../.env.example"), "utf8").includes("GITHUB_WEBHOOK_SECRET"),
)
for (const rel of ["app/api/v1/snapshot/route.ts", "app/llms.txt/route.ts", "app/llms-full.txt/route.ts"]) {
  checkTrue(`validator:${rel}`, fs.readFileSync(path.resolve(__dirname, "..", rel), "utf8").includes("conditionalDocument"))
}

if (failures.length > 0) {
  console.error(`\n❌ Agent-readiness failed with ${failures.length} mismatch(es).`)
  process.exit(1)
}
console.log("\n✔ Agent-readiness contracts verified.")
