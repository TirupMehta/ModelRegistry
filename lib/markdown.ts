import { companies } from "@/data/companies"
import { modelsData } from "@/data/models"
import { datasetRevision } from "@/data/revision"
import fs from "node:fs"
import path from "node:path"
import snapshotManifestJson from "@/public/verify/manifest.json"
import { SITE_NAME, SITE_URL, CONTACT_EMAIL } from "@/lib/site"
import { REPO_URL } from "@/lib/github"
import { formatPriceLong, isUsdPriced, priceSymbol } from "@/lib/utils"
import { activePromo } from "@/lib/promo"
import { CONTESTED_SPREAD, MIN_TESTS_FOR_STANDING, STANDING_VERSION } from "@/lib/standing"
import { buildIndependentStanding } from "@/lib/independent"
import { INDEPENDENT_BENCHMARKS, ARENA_EVALUATOR } from "@/data/independent-benchmarks"
import { buildAgreement } from "@/lib/agreement"
import { LEADERBOARD_VERSION, MIN_COHORT_SIZE, leaderboardStats } from "@/lib/leaderboards"
import { splitLineup } from "@/lib/currency"
import { bestPageTitle, bestSlug, buildBestAnswers } from "@/lib/best"
import { buildSpecialistBoards, specialistBoardBySlug, specialistCell, specialistLeadValue } from "@/lib/specialist"
import { costStory, labClaimStory } from "@/lib/insights"
import { buildComparison, compareHref, publishedComparisons, resolveComparison } from "@/lib/seo"
import { IRT_COHORTS, IRT_COUNTS, IRT_METHOD, IRT_SCORES } from "@/data/irt-scores"
import { providerApiIds } from "@/data/api-ids"
import { huggingfaceSnapshot } from "@/data/huggingface"
import { API_USE_PROMPT, buildContributePrompt } from "@/lib/agent-prompts"

/**
 * Markdown representations of the public site, served through
 * /api/markdown and reached by content negotiation (see middleware.ts).
 *
 * Rules:
 * - Every document is derived from the live dataset, never hand-copied, so a
 *   model added today appears in the Markdown view without a second edit.
 * - Unknown paths get a real 404 with a recovery block. The recovery block
 *   names the docs, sitemap and llms.txt so an agent can recover without
 *   guessing URLs.
 * - These documents mirror the HTML pages. They never carry facts the HTML
 *   page does not, and they keep the same honest verification language.
 */

export type MarkdownDocument = {
  status: number
  body: string
}

const REVISED_LABEL = formatLongDate(datasetRevision.revisedAt)

function formatLongDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
}

function pageUrl(path: string): string {
  return path === "/" ? SITE_URL : `${SITE_URL}${path}`
}

function cell(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim()
}

function table(headers: string[], rows: string[][]): string {
  const head = `| ${headers.map(cell).join(" | ")} |`
  const rule = `| ${headers.map(() => "---").join(" | ")} |`
  const body = rows.map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n")
  return [head, rule, body].filter(Boolean).join("\n")
}

function pricingLabel(m: (typeof modelsData)[number]): string {
  return formatPriceLong(m)
}

const DATASET_FACTS = (() => {
  const oldestVerificationDate = modelsData.reduce(
    (acc, m) => (!acc || m.lastVerifiedAt < acc ? m.lastVerifiedAt : acc),
    ""
  )
  return { labs: Object.keys(companies).length, oldestVerificationDate }
})()

/** Shared tail for page documents: where to find the rest of the site. */
const RESOURCE_LINKS = `- Human page: {PAGE}
- API reference: ${SITE_URL}/docs
- OpenAPI description: ${SITE_URL}/openapi.json
- Sitemap: ${SITE_URL}/sitemap.xml
- llms.txt: ${SITE_URL}/llms.txt
- JSON API: ${SITE_URL}/api/v1/models`

function resourceLinks(path: string): string {
  return RESOURCE_LINKS.replace("{PAGE}", pageUrl(path))
}

function frontMatter(title: string, description: string): string {
  return `# ${title}

${description}`
}

function flagshipsTable(): string {
  const rows = modelsData
    .filter((m) => m.isCompanyFlagship)
    .sort((a, b) => Object.keys(companies).indexOf(a.companyId) - Object.keys(companies).indexOf(b.companyId))
    .map((m) => [
      m.companyName,
      `[${m.name}](${SITE_URL}/models/${m.id})`,
      m.releaseDate,
      m.contextWindowTokens > 0 ? m.contextWindow : "n/a (non-token)",
      pricingLabel(m),
    ])
  return table(["Laboratory", "Flagship", "Released", "Context", "Pricing"], rows)
}

function homeDocument(): MarkdownDocument {
  const { oldestVerificationDate } = DATASET_FACTS
  const newest = [...modelsData].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))[0]
  const body = `# ${SITE_NAME} - frontier AI model registry

${SITE_NAME} is an open, source-linked registry of frontier AI model specifications:
context window, parameters, pricing, modalities, license, release date, and the
benchmarks each laboratory reports. Every record carries its sources, per-field citations, and a last-verified date.

- Dataset revision: ${datasetRevision.datasetVersion} (data revised ${REVISED_LABEL})
- Coverage: ${modelsData.length} models across ${DATASET_FACTS.labs} laboratories
- Verification: all ${modelsData.length} models cite primary sources with per-field citations; oldest source check ${oldestVerificationDate}
- Newest record: ${newest ? `${newest.name} (${newest.companyName}), released ${newest.releaseDate}` : "none"}
- License: MIT (open data)
- Newest-first release feed: ${SITE_URL}/rss.xml

## When to use ModelRegistry

Use it when you need structured, source-linked facts about public frontier models:

- Compare context windows, prices, modalities, or licenses across laboratories.
- Resolve a laboratory's current primary flagship, or its newest checkpoint.
- Fetch one model record by stable id without downloading the full registry.
- Poll a changelog diff instead of re-reading every lab announcement page.

Do not use it for model weights, training runs, inference, or artifact
versioning. It is not an MLOps model registry.

## Primary flagship per laboratory

${flagshipsTable()}

## Machine-readable access

- \`GET ${SITE_URL}/api/v1/models\` - full registry as JSON (filters: company, category, openWeights, flagshipOnly, latestOnly)
- \`GET ${SITE_URL}/api/v1/models/{id}\` - one record, stable kebab-case id
- \`GET ${SITE_URL}/api/v1/models/{id}/providers\` - current OpenRouter listings for mapped models
- \`GET ${SITE_URL}/api/v1/changes?since=YYYY-MM-DD\` - changelog diff for incremental sync
- \`GET ${SITE_URL}/api/v1/snapshot\` - versioned full-dataset download
- \`GET ${SITE_URL}/llms.txt\` - compact per-lab summary
- \`GET ${SITE_URL}/llms-full.txt\` - exhaustive field matrix
- \`GET ${SITE_URL}/api/check-updates\` - dataset revision and oldest source-review date
- \`POST ${SITE_URL}/api/mcp\` - MCP server endpoint (JSON-RPC 2.0, stateless; tools: list_models, get_model, list_labs, get_changes, get_health, read_page_markdown)

All of the above are free, unauthenticated, and read-only. Send
\`Accept: text/markdown\` to any HTML route for the Markdown version.

## Human pages

- Flagships: ${SITE_URL}/flagships
- Laboratories: ${SITE_URL}/companies
- Best model by task: ${SITE_URL}/best
- Specialist boards: ${SITE_URL}/best/voice (voice), ${SITE_URL}/best/video (text-to-video), ${SITE_URL}/best/decisions (decision models)
- Pricing comparison: ${SITE_URL}/pricing
- Context windows: ${SITE_URL}/context
- Open weights and licenses: ${SITE_URL}/licenses
- Modalities: ${SITE_URL}/modalities
- Release timeline: ${SITE_URL}/timeline
- Changelog: ${SITE_URL}/changelog
- Retired models: ${SITE_URL}/retired
- Methodology: ${SITE_URL}/methodology
- Editorial policy: ${SITE_URL}/editorial-policy
- About: ${SITE_URL}/about
- Contact: ${SITE_URL}/contact
- Privacy: ${SITE_URL}/privacy
- API reference: ${SITE_URL}/docs
- Sitemap: ${SITE_URL}/sitemap.xml
`
  return { status: 200, body }
}

function docsDocument(): MarkdownDocument {
  const labIds = Object.keys(companies).join(", ")
  const labList = Object.values(companies)
  // Sample mirrors GET /api/v1/models in trimmed form, derived from the live
  // dataset exactly as the HTML reference derives it, so the two cannot rot
  // independently.
  const sampleFlagship = modelsData.find((m) => m.isCompanyFlagship)
  const openaiFlagship = modelsData.find((m) => m.companyId === "openai" && m.isCompanyFlagship)
  const openaiCheckpoint = modelsData.find(
    (m) => m.companyId === "openai" && m.isLatestCheckpoint && !m.isCompanyFlagship
  )
  const sampleSourceUrl =
    sampleFlagship?.sources?.[0]?.url ?? sampleFlagship?.links?.announcement ?? ""
  const sampleResponse = `{
  "status": "success",
  "total": ${modelsData.length},
  "updatedAt": "${datasetRevision.revisedAt}",
  "datasetVersion": "${datasetRevision.datasetVersion}",
  "metadata": { "registry": "ModelRegistry", "license": "Open Data / MIT" },
  "companies": [{ "id": "openai", "page": "/companies/openai",
    "latestFlagship": "${openaiFlagship?.name ?? ""}", "latestCheckpoint": "${openaiCheckpoint?.name ?? ""}" }],
  "models": [{
    "id": "${sampleFlagship?.id ?? ""}",
    "name": "${sampleFlagship?.name ?? ""}",
    "releaseDate": "${sampleFlagship?.releaseDate ?? ""}",
    "pricing": { "input": ${sampleFlagship?.pricing.input ?? 0}, "output": ${sampleFlagship?.pricing.output ?? 0} },
    "verificationStatus": "${sampleFlagship?.verificationStatus ?? ""}",
    "sources": [{ "url": "${sampleSourceUrl}", "sourceType": "${sampleFlagship?.sources?.[0]?.sourceType ?? "announcement"}" }]
  }]
}`
  const body = `# ModelRegistry API Reference

Free, unauthenticated, read-only REST API for the open frontier AI model
registry at ${SITE_URL}. No keys, no signup, no OAuth. Responses carry
\`Access-Control-Allow-Origin: *\`, so browser code can call the API directly.

Base URL: ${SITE_URL}
Machine description: ${SITE_URL}/openapi.json (OpenAPI 3.1)
OpenAPI operation ids map 1:1 to the endpoints below.

ModelRegistry exposes every record as machine-readable data. The REST API
serves versioned JSON, feeds cover syndication and AI ground truth, and
badges plus CLI routes cover embedding and terminal workflows. Everything
below is public, free, and requires no account.

## Authentication

There is none. No API keys, no tokens, no OAuth scopes, no signup. Every
endpoint on this page answers anonymous requests, from browsers, servers,
CI jobs, and agents alike. Responses include
\`Access-Control-Allow-Origin: *\`, so browser-side applications can call the
API directly without a proxy.

Because the API is open by design, please cache responses on your side for
high-traffic use. The dataset changes when labs ship - typically a few
times per week - so aggressive polling gains nothing.

## Rate limits and caching

No per-client limit is enforced on reads today. Every API response
advertises the advisory budget so an agent can self-throttle instead of
discovering it through a 429:

| Header or route | Kind | Meaning |
| --- | --- | --- |
| \`RateLimit\` | header | \`"default";r=600;t=60\` - 600 requests per 60-second window. |
| \`X-RateLimit-Limit\` · \`X-RateLimit-Window\` | header | 600 and 60, for clients that only read the X-RateLimit-* family. |
| \`Retry-After\` | header | Seconds to wait, sent with any 429. |
| REST · feeds · badges | edge cache | public, s-maxage=3600, stale-while-revalidate=86400. Freshness of up to one hour; stale copies served while revalidating. |
| \`/api/check-updates\` | dynamic | Evaluated per request. Its upstream heartbeat is cached for 5 minutes; the counts always reflect the live dataset. |

Practical guidance: poll \`/api/check-updates\` no more than once every
5 minutes, and treat a change in \`trackedModelsCount\` as your signal to
re-fetch \`/api/v1/models\`. For incremental sync, poll
\`/api/v1/changes?since=YYYY-MM-DD\` and fetch only the changed records via
\`/api/v1/models/{id}\`.

## Conventions

- GET only - the registry is read-only, so there are no write, update, or delete operations.
- Unknown filter values return HTTP 200 with an empty collection, not an error.
- Ids are stable kebab-case and matched case-insensitively.
- Cache responses: REST and feeds send \`public, s-maxage=3600, stale-while-revalidate=86400\`.
- Rate budget: 600 requests per minute per client, advertised on every API
  response through \`RateLimit\` and \`X-RateLimit-*\` headers. A 429 carries
  \`Retry-After\`; honour it.

## Errors

The API prefers empty results over failed requests. Unknown filter values
return HTTP 200 with an empty collection - parse defensively and key off
\`status\` and \`total\`. Real errors are always JSON, never an HTML error
page, and always carry a machine-readable code:

\`\`\`json
{
  "status": "error",
  "error": "Model 'xyz' not found.",
  "code": "model_not_found",
  "hint": "List known ids via GET /api/v1/models.",
  "docs": "${SITE_URL}/docs#errors"
}
\`\`\`

Machine-readable \`code\` values include \`bad_request\`, \`invalid_date\`,
\`invalid_limit\`, \`model_not_found\`, \`route_not_found\`,
\`method_not_allowed\`, \`rate_limited\`, and \`internal_error\`. Branch on
\`code\`; show \`error\` to people; follow \`hint\` to recover.

| Case | Status | Meaning |
| --- | --- | --- |
| 200 + empty list | filters | \`?company=unknownlab\` or a category with no matches. status stays "success", total is 0. |
| bad_request | 400 · 422 | Missing or malformed input. The error field says what to fix. |
| invalid_date · invalid_limit | 400 | /api/v1/changes rejects malformed dates and limits with these codes. |
| model_not_found · route_not_found | 404 | Unknown record id or unknown API path. 404s list valid endpoints and, where resolvable, a suggested record. |
| method_not_allowed | 405 | Anything other than GET or HEAD on /api/v1/*. An Allow header lists the supported methods. |
| rate_limited | 429 | Throttled request. Retry-After gives the wait in seconds. |
| 500 | og images | /api/og returns a plain-text error body if card rendering fails. Retry once before reporting. |

## GET /api/v1/models

The primary endpoint. Returns the full registry - every model with its
specifications - plus a per-laboratory rollup. All parameters are optional
and combinable.

| Parameter | Type | Meaning |
| --- | --- | --- |
| \`company\` | string | Lab id: ${labIds} |
| \`category\` | string | flagship · reasoning · open-weights · code · multimodal · audio · image · video |
| \`openWeights\` | string | "true" for downloadable weights, "false" for proprietary API models. |
| \`flagshipOnly\` | string | "true" returns exactly one primary flagship per laboratory. |
| \`latestOnly\` | string | "true" returns each lab's newest shipped checkpoint(s). |

\`\`\`json
${sampleResponse}
\`\`\`

\`\`\`bash
curl -s "${SITE_URL}/api/v1/models?flagshipOnly=true"
\`\`\`

## GET /api/v1/models/{id}

Poll one model without pulling the full registry. IDs are stable
kebab-case and matched case-insensitively. Unknown ids return a JSON
404 with a flagship suggestion when the slug unambiguously belongs to
one lab. Supports \`If-None-Match\` / 304 like the list endpoint.

\`\`\`bash
curl -s ${SITE_URL}/api/v1/models/gpt-6-astra | head -c 300
# 404 shape: {"status":"error","error":"Model 'xyz' not found.","suggestion":"...","suggestionPage":"/models/..."}
\`\`\`

### GET /api/v1/models/{id}/providers

Returns current OpenRouter endpoint listings, provider-specific prices, and
limits where an exact model mapping exists. This provider snapshot does not
update or verify the lab-sourced facts in the registry. An unmapped record
may still be available through other providers.

\`\`\`bash
curl -s ${SITE_URL}/api/v1/models/gpt-6-astra/providers
\`\`\`

\`status\` is \`listed\`, \`unmapped\`, \`no_endpoints\`, or \`lookup_failed\`.

## GET /api/v1/changes

Incremental sync over per-model changelog history - same source as
[changelog](${SITE_URL}/changelog), newest first. Poll with
\`?since=YYYY-MM-DD\` (inclusive), then fetch each changed record via
\`/api/v1/models/{id}\`. Unknown model/company filters return 200 with an
empty list; malformed dates return 400.

| Parameter | Type | Meaning |
| --- | --- | --- |
| \`since\` | date | Inclusive lower bound, YYYY-MM-DD - e.g. 2026-10-01. |
| \`until\` | date | Inclusive upper bound, YYYY-MM-DD. |
| \`model\` | string | Filter to one record id (case-insensitive). |
| \`company\` | string | Filter to one laboratory id (e.g. openai). |
| \`limit\` | integer | Max entries returned. Defaults to 100, capped at 500. total is the full match count. |

Malformed dates or limits return 400 with code \`invalid_date\` or
\`invalid_limit\`.

\`\`\`bash
curl -s "${SITE_URL}/api/v1/changes?since=2026-10-01" | head -c 300
\`\`\`

## The model object

Every entry in \`models[]\` follows this shape. Fields marked conditional
appear only where they apply.

| Field | Type | Meaning |
| --- | --- | --- |
| \`id\` | string | Stable kebab-case identifier. Never reused; suitable as a long-lived foreign key. |
| \`companyId\` · \`companyName\` | string | Owning laboratory. companyId matches ?company= and /companies/:id. |
| \`name\` · \`version\` | string | Display name and lab version string (e.g. "6.0-Astra", "V4.1-Flash-Beta"). |
| \`releaseDate\` | date | First public availability, YYYY-MM-DD. The canonical ordering key across the registry. |
| \`isCompanyFlagship\` | boolean | Exactly one true per lab - its primary general-purpose model. |
| \`isLatestCheckpoint\` | boolean | True for the lab's newest shipped release. May coincide with the flagship. |
| \`category\` · \`categoryLabel\` | string | Machine bucket (image, video, flagship…) plus the human display label. |
| \`contextWindow(Tokens)\` | string · number | Human string plus sortable token count. Visual models use descriptive windows with a 0 count so they never outrank token models. |
| \`parameters\` | string | Architecture description. "Undisclosed (…)" where the lab has published nothing - never fabricated. |
| \`pricing\` · \`pricingUnit\` · \`pricingCurrency\` | object · string? · string? | Per-1M-token input/output USD by default; pricingUnit (e.g. "per second") marks non-token billing; pricingCurrency (e.g. "INR" or "CNY") marks a price the lab publishes in another currency, shown as published and never converted. |
| \`modalities\` | string[] | Text · Vision · Audio · Video · Code · Image, as applicable. |
| \`benchmarks\` | object | Lab-published scores only (sweBench, mmluPro, gpqa…). Empty object means none published. |
| \`links\` | object | Official announcement, playground, paper, apiDocs, weights URLs. Announcement is mandatory per contribution policy. |
| \`variants?\` | object[] | Named sub-releases shipped under one entry (e.g. API twins), each with role, detail, pricing note, and docs link. |

## Examples

Each recipe below does one job - pick your language, copy, run.

### 01 · One flagship per lab - cURL

\`\`\`bash
curl -s "${SITE_URL}/api/v1/models?flagshipOnly=true" | head -c 400
\`\`\`

### 02 · Newest video checkpoints - Python

\`\`\`python
import requests
res = requests.get("${SITE_URL}/api/v1/models",
    params={"category": "video", "latestOnly": "true"}).json()
for m in res["models"]:
    print(m["name"], "-", m["releaseDate"])
\`\`\`

### 03 · Filter by lab in the browser - JavaScript

\`\`\`javascript
// No proxy needed - the API sends Access-Control-Allow-Origin: *
const { total, models } = await (
  await fetch("${SITE_URL}/api/v1/models?company=deepseek")
).json();
\`\`\`

## Agent prompts

Copy-paste prompts that teach any AI agent to contribute models or query
this registry. Same source as the header button and README - always current.

1. Copy the prompt
2. Paste to your agent
3. Run pnpm test & open a PR

### Contribute a model - full workflow

\`\`\`text
${buildContributePrompt()}
\`\`\`

### Query the API - agent briefing

\`\`\`text
${API_USE_PROMPT}
\`\`\`

## Agent access

The same site serves agents without a separate API. Ask for Markdown
with content negotiation, discover it through
[llms.txt](${SITE_URL}/llms.txt), and read the machine description from
[OpenAPI 3.1](${SITE_URL}/openapi.json).

| Route | Kind | Meaning |
| --- | --- | --- |
| \`Accept: text/markdown\` | header | Any HTML page, including /, returns Markdown with Content-Type: text/markdown and Vary: Accept. HTML is unchanged for text/html. |
| \`GET /api/markdown?path=/…\` | endpoint | Direct Markdown view without relying on negotiation. Unknown paths return a Markdown 404 with a recovery block. |
| \`GET /llms.txt\` · \`/llms-full.txt\` | text | Compact site guide, then the exhaustive field matrix. |
| \`GET /.well-known/agent-skills/index.json\` | JSON | Agent Skills discovery index with a digest computed from the served SKILL.md. |
| \`GET /sitemap.xml\` | XML | Every indexable HTML URL, with content-based lastModified dates. |

\`\`\`bash
# Markdown version of the homepage
curl -sS -H 'Accept: text/markdown' ${SITE_URL}/

# Markdown 404: same status, parseable body
curl -sS -i -H 'Accept: text/markdown' ${SITE_URL}/no-such-page

# Machine description with operationIds and error schemas
curl -s ${SITE_URL}/openapi.json | head -c 400
\`\`\`

## CLI and plain text

Three terminal-native routes need no install at all - the root URL sniffs
curl and answers in plain text. For filters, tables, and \`--json\` output
there is also an official CLI (\`cli/\` in the repository: zero
dependencies, Node 18+). See the [CLI page](${SITE_URL}/cli) for install
and commands.

### GET /

\`\`\`bash
curl -s ${SITE_URL}   # auto-detected dashboard
\`\`\`

### GET /latest

\`\`\`bash
curl -s ${SITE_URL}/latest   # short alias for the feed
\`\`\`

### GET /api/v1/cli

\`\`\`bash
curl -s ${SITE_URL}/api/v1/cli   # flagships + checkpoints table
\`\`\`

### CLI package

\`\`\`bash
git clone https://github.com/TirupMehta/ModelRegistry.git
node ModelRegistry/cli/index.mjs models --flagship-only
node ModelRegistry/cli/index.mjs model <id> --json
node ModelRegistry/cli/index.mjs changes --since 2026-11-01
node ModelRegistry/cli/index.mjs markdown /docs
\`\`\`

Zero-dependency Node 18+ script, published package prepared at \`cli/\`
(not yet on npm). Every command supports \`--json\` and \`--base-url\`.

## MCP server

A hosted Model Context Protocol server for any MCP-capable AI client:
Claude, Cursor, Codex, Windsurf, or your own agent. Stateless JSON-RPC
2.0 over POST (MCP 2025-06-18 revision), serving the same dataset the
REST API serves, so the two surfaces never disagree.

Register the URL \`${SITE_URL}/api/mcp\` - most clients take it verbatim in
their MCP config:

\`\`\`json
{
  "mcpServers": {
    "modelregistry": {
      "url": "${SITE_URL}/api/mcp"
    }
  }
}
\`\`\`

Claude Code: \`claude mcp add --transport http modelregistry ${SITE_URL}/api/mcp\`

| Tool | Meaning |
| --- | --- |
| \`list_models\` | Filtered /api/v1/models, trimmed per-record output. |
| \`get_model\` | One full record: specs, benchmarks, per-field source citations, changelog. |
| \`list_labs\` | Every tracked laboratory with flagship and checkpoint. |
| \`get_changes\` | Changelog entries since a date for incremental sync. |
| \`get_health\` | Dataset version, coverage, oldest source review date. |
| \`read_page_markdown\` | Any page rendered as Markdown. |

The server also exposes four prompts (\`registry_overview\`,
\`research_model\`, \`compare_models\`, \`incremental_sync\`) and eight
Markdown resources (\`modelregistry://home\`, \`/docs\`, \`/about\`,
\`/methodology\`, \`/open-source\`, \`/cli\`, \`/contact\`, \`/privacy\`,
\`/llms.txt\`, plus \`modelregistry://page/{+path}\` for any page).
Auto-discovery: \`${SITE_URL}/.well-known/mcp\`.

Missing records return \`model_not_found\` inside an \`isError\` result - the
same code + hint contract as the REST API. Tool outcomes are data facts
only: no live availability claims.

## GET /api/v1/snapshot

Versioned full-dataset JSON download with a dated filename.

## GET /api/check-updates

Dataset revision, oldest source-review date, and an unrelated
upstream reachability heartbeat. Poll no more than once every five minutes.

## GET /api/v1/cli

Fixed-width plain-text flagships table for terminals.

## Feeds

- [GET /rss.xml](${SITE_URL}/rss.xml): RSS 2.0 - one item per model, newest first.
- [GET /feed.json](${SITE_URL}/feed.json): JSON Feed 1.1.
- [GET /llms.txt](${SITE_URL}/llms.txt): Per-lab ground truth for answer engines and crawlers.
- [GET /llms-full.txt](${SITE_URL}/llms-full.txt): Exhaustive dump - every field of every model, including variants.
- [GET /openapi.json](${SITE_URL}/openapi.json): OpenAPI 3.1 description.

## Badges and health

Live SVG shields for lab flagships and per-model specs, plus a heartbeat
endpoint with edge-cache status and live dataset counts.

\`\`\`text
[![OpenAI](${SITE_URL}/api/badge/openai)](${SITE_URL})
${SITE_URL}/api/badge/[company]
${SITE_URL}/api/badge?model=<id>&type=spec|context|pricing|status
${SITE_URL}/api/check-updates
\`\`\`

## Versioning

The \`/v1/\` prefix is a stability contract: breaking renames or removals
ship under a new version, never silently. Additive changes - new fields,
new labs, new models - land in v1 without notice. Recent additive changes:
per-record provenance (\`sources\`, \`fieldSources\`, \`verificationStatus\`,
\`changeLog\`), dataset versioning, ETag support, per-second pricing units
for audio models, and scheduled price windows (\`promoEndsAt\`) on pricing
citations.

Model \`id\` values are append-only. Entries are never deleted or recycled -
retired slugs resolve to the lab's flagship through the fallback documented
in the Errors section.

## Laboratories

Every lab has a profile page with its full release history. Pass its id as
\`?company=\` to filter the API.

${labList.map((lab) => `- [${lab.name}](${SITE_URL}/companies/${lab.id})`).join("\n")}

## Citing this registry

Cite the canonical record URL plus the dataset version you used, e.g.
\`https://modelregistry.tirup.in/models/mistral-large-4 (dataset ${datasetRevision.datasetVersion})\`.
Record IDs are stable; field values can be corrected, with history on
[changelog](${SITE_URL}/changelog). Versioned full-dataset downloads:
\`/api/v1/snapshot\`. Benchmark figures are lab-reported - cite the linked
primary source for the number itself.

## Support

Something wrong with the data or an endpoint? Open an issue on
[GitHub](https://github.com/TirupMehta/ModelRegistry/issues) - model
corrections take 60 seconds via \`data/models.ts\`, and the full pipeline
(site, API, feeds, README) re-syncs automatically.
`
  return { status: 200, body }
}
function modelDocument(id: string): MarkdownDocument | null {
  const model = modelsData.find((m) => m.id.toLowerCase() === id.toLowerCase())
  if (!model) return null

  const benchEntries = Object.entries(model.benchmarks ?? {})
  // Phase 2 facts, emitted only when verified. A missing repository or download
  // count produces no row at all, never a zero or a placeholder.
  const apiIds = providerApiIds.filter((entry) => entry.modelId === model.id).map((entry) => entry.id)
  const hub = huggingfaceSnapshot.records[model.id]
  const extraRows = [
    ...(apiIds.length > 0 ? [`| API model ID | ${apiIds.map((id) => `\`${id}\``).join(", ")} |`] : []),
    ...(hub
      ? [
          `| Repository | [${hub.repo}](https://huggingface.co/${hub.repo}) |`,
          ...(typeof hub.downloads === "number"
            ? [`| Downloads, 30 days | ${hub.downloads.toLocaleString("en-US")} (Hugging Face Hub, ${huggingfaceSnapshot.retrievedAt}) |`]
            : []),
          ...(hub.licenseSpdx ? [`| Repository licence | ${hub.licenseSpdx} |`] : []),
        ]
      : []),
  ].join("\n")
  const sourceLines =
    model.sources.length > 0
      ? model.sources
          .map((s) => `- [${s.title}](${s.url}) - ${s.publisher}, ${s.sourceType}, accessed ${s.accessedAt}`)
          .join("\n")
      : "- No source recorded yet."

  const body = `# ${model.name} - ${model.companyName}

${model.highlight}

| Field | Value |
| --- | --- |
| Record id | \`${model.id}\` |
| Laboratory | ${model.companyName} (\`${model.companyId}\`) |
| Released | ${model.releaseDate} |
| Category | ${model.categoryLabel} |
| Primary flagship | ${model.isCompanyFlagship ? "yes" : "no"} |
| Latest checkpoint | ${model.isLatestCheckpoint ? "yes" : "no"} |
| Context window | ${model.contextWindow} |
| Max output | ${model.maxOutputTokens} |
| Parameters | ${model.parameters} |
| Pricing | ${formatPriceLong(model)} |
| License | ${model.license} |
| Modalities | ${model.modalities.join(", ")} |
| Sources | ${model.sources.length} primary source${model.sources.length === 1 ? "" : "s"} (last checked ${model.lastVerifiedAt}) |
${extraRows}

${benchEntries.length > 0 ? `## Lab-reported benchmarks\n\n${table(["Benchmark", "Score"], benchEntries.map(([k, v]) => [k, v]))}\n` : "## Benchmarks\n\nNo benchmark figures published for this record.\n"}
## Sources

${sourceLines}

## Links

- Human page: ${SITE_URL}/models/${model.id}
- JSON record: ${SITE_URL}/api/v1/models/${model.id}
- Provider listings: ${SITE_URL}/api/v1/models/${model.id}/providers
- Laboratory page: ${SITE_URL}/companies/${model.companyId}
- Changelog: ${SITE_URL}/changelog

Benchmark figures are lab-reported, not independently reproduced. Cite the
linked primary source for the number itself.
`
  return { status: 200, body }
}

function companyDocument(id: string): MarkdownDocument | null {
  const company = companies[id]
  if (!company) return null
  const owned = modelsData
    .filter((m) => m.companyId === company.id)
    .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))

  const rows = owned.map((m) => [
    `[${m.name}](${SITE_URL}/models/${m.id})`,
    m.releaseDate,
    m.categoryLabel,
    m.isCompanyFlagship ? "flagship" : m.isLatestCheckpoint ? "latest checkpoint" : "tracked",
    m.contextWindowTokens > 0 ? m.contextWindow : "n/a",
    pricingLabel(m),
  ])

  const body = `# ${company.name}

${company.description}

- Laboratory id: \`${company.id}\`
- Website: ${company.website}
- Headquarters: ${company.headquarters}
- Tracked records: ${owned.length}
- Human page: ${SITE_URL}/companies/${company.id}
- JSON filter: ${SITE_URL}/api/v1/models?company=${company.id}

## Tracked models

${table(["Model", "Released", "Category", "Role", "Context", "Pricing"], rows)}
`
  return { status: 200, body }
}

function listDocument(
  path: string,
  title: string,
  lead: string,
  headers: string[],
  rows: string[][],
  extra = ""
): MarkdownDocument {
  const body = `${frontMatter(title, lead)}

${table(headers, rows)}
${extra}
${resourceLinks(path)}
`
  return { status: 200, body }
}

const STATIC_PAGES: Record<string, () => MarkdownDocument> = {
  "/": homeDocument,
  "/docs": docsDocument,
  "/insights": insightsDocument,
  "/insights/lab-claims-vs-independent": labClaimsDocument,
  "/insights/cost-of-intelligence": costDocument,
  "/compare": compareIndexDocument,
  "/score": scoreDocument,
  "/best": bestDocument,
  "/trust": trustDocument,
  "/verify": verifyDocument,
  "/irt": irtDocument,
  "/about": () => ({
    status: 200,
    body: `${frontMatter(
      "About ModelRegistry",
      `${SITE_NAME} is an open registry of frontier AI model specifications: context
window, parameter count, release date, pricing, modalities, license, and the
benchmarks each laboratory reports, with links to the primary source behind
every field.

It exists so one question - what are the current flagship models, and what do
they actually do? - does not require reading a dozen announcement pages, a
pricing table, and three changelogs.

## What it is not

The phrase "model registry" also names MLOps tooling. MLflow, SageMaker and
Vertex AI registries store the artifacts a team trained itself, with versions,
stages and deployment hooks. ModelRegistry does not store weights, run training,
or host inference. It indexes what AI labs publish about public frontier models.

## Who maintains it

The project is maintained by Tirup Mehta. Source code, dataset and source audit
are public at https://github.com/TirupMehta/ModelRegistry. Corrections go through
the suggestion form and maintainer review; a generated issue never publishes a
record on its own. See ${SITE_URL}/contact for reachable channels.

## How current is it

Dataset ${datasetRevision.datasetVersion}, revised ${REVISED_LABEL}, covering
${modelsData.length} models across ${DATASET_FACTS.labs} laboratories. Each record
carries its own last-verified date, which is a source-review date, not a live
availability signal.`
    )}

${resourceLinks("/about")}
`,
  }),
  "/why": () => ({
    status: 200,
    body: `${frontMatter(
      "Why use ModelRegistry",
      `A new model launches and the usual routine is fifteen tabs: announcement,
pricing, model card, docs, two leaderboards that disagree. ModelRegistry reads
those pages once and keeps the answer in one place, with the source linked next
to every figure.

## For agents

No account and no key:

- MCP server: ${SITE_URL}/api/mcp (list_models, get_model, list_labs, get_changes, get_health, read_page_markdown).
- Markdown on request: send "Accept: text/markdown" to any page.
- ${SITE_URL}/llms.txt for the map, ${SITE_URL}/llms-full.txt for the full matrix.
- ${SITE_URL}/openapi.json for the JSON API contract.
- Dated changelogs at ${SITE_URL}/changelog, with RSS and JSON Feed, so a client
  can fetch only what changed.

## Connect

Claude Code: claude mcp add --transport http modelregistry ${SITE_URL}/api/mcp

Other MCP clients (merge into the client's MCP config):
{ "mcpServers": { "modelregistry": { "url": "${SITE_URL}/api/mcp" } } }

Then call get_health to confirm the connection and read datasetVersion.

## Scale

${modelsData.length} models across ${DATASET_FACTS.labs} laboratories, dataset
${datasetRevision.datasetVersion}, revised ${REVISED_LABEL}.

## Limits

Records report what laboratories publish. A last-verified date is a source-review
date, not a live availability signal. Figures a laboratory does not state are
written as "Undisclosed". Results from different tests are not merged into a
universal "best".`
    )}

${resourceLinks("/why")}
`,
  }),
  "/methodology": () => ({
    status: 200,
    body: `${frontMatter(
      "Methodology",
      `How records enter the registry, what each verification status means, and how
benchmark figures are attributed.

- **Inclusion**: a model is tracked when a laboratory publishes it and at least
  one primary source documents its release.
- **Sources**: every record cites the primary sources it was read from
  (announcement, model card, API docs, pricing page) with per-field citations
  showing which source supports which fact.
- **Last-verified date**: the date those sources were reviewed. It is a
  source-review date, not a live availability claim.
- **Retired**: the laboratory has withdrawn or superseded the model; the
  record stays for history.
- **Benchmarks** are lab-reported unless a model page says otherwise. Figures
  from different harness versions or test conditions are not directly
  comparable and are never used to crown a universal winner.`
    )}

${resourceLinks("/methodology")}
`,
  }),
  "/editorial-policy": () => ({
    status: 200,
    body: `${frontMatter(
      "Editorial policy",
      `${SITE_NAME} separates lab-published specifications from live provider offers.
Corrections are versioned in each record's changelog with the date and, where
available, the source that justified the change.

- Claims must trace to a primary source the reviewer could open.
- A price is attributed to the laboratory or provider that publishes it; a
  provider listing never silently overwrites a lab specification.
- A correction that removes a claim is recorded, not erased.
- Contributions are suggestions until a maintainer reviews them.`
    )}

${resourceLinks("/editorial-policy")}
`,
  }),
  "/open-source": () => ({
    status: 200,
    body: `${frontMatter(
      "Open source",
      `The registry is MIT licensed and developed in public. The dataset records,
the site source, the CLI, and the agent skills all live in one repository -
what the community sees is what runs in production.

- Repository: ${REPO_URL}
- License: MIT (see LICENSE in the repository)
- Commit history: ${REPO_URL}/commits/main
- Contributor graph: ${REPO_URL}/graphs/contributors
- Merged pull requests: ${REPO_URL}/pulls?q=is%3Apr+is%3Amerged
- Human page with live pushes, contributors, and merged PRs: ${SITE_URL}/open-source

## How to contribute

- **Add a model**: open an issue at ${REPO_URL}/issues or use the suggestion
  form at ${SITE_URL}/suggest. Every fact needs a primary source you actually
  opened (announcement, model card, API pricing page, or weights repository).
- **Correct a record**: use the data-correction template -
  ${REPO_URL}/issues/new?template=data-correction.yml
- **Code, docs, or feeds**: open an issue or pull request; run \`pnpm test\`
  first - it validates the schema and keeps every surface in sync.
- **Security reports**: never a public issue. Follow
  ${REPO_URL}/blob/main/SECURITY.md.

A generated issue never publishes a record: maintainer review and source
checks are required before anything appears in the dataset.`
    )}

${resourceLinks("/open-source")}
`,
  }),
  "/contact": () => ({
    status: 200,
    body: `${frontMatter(
      "Contact ModelRegistry",
      `Use these channels for the specific job you have. There is no phone line and
no sales team.

- **Email**: ${CONTACT_EMAIL} for questions, corrections, privacy and
  data-deletion requests, or anything that needs a reply rather than a public
  thread. Put "privacy" or "security" in the subject when the request is
  sensitive.
- **Data corrections and missing models**: open an issue at
  https://github.com/TirupMehta/ModelRegistry/issues, or use
  ${SITE_URL}/suggest. Include the model, the field, and the primary source.
- **Security reports**: follow the security policy at
  https://github.com/TirupMehta/ModelRegistry/blob/main/SECURITY.md. Do not file
  a public issue for a vulnerability.
- **Everything else** (collaboration, press, attribution): LinkedIn
  https://www.linkedin.com/in/TirupMehta or GitHub
  https://github.com/TirupMehta.
- **Privacy and data requests**: see ${SITE_URL}/privacy.

Typical response time is a few days. There is no guaranteed service level.`
    )}

${resourceLinks("/contact")}
`,
  }),
  "/privacy": () => ({
    status: 200,
    body: `${frontMatter(
      "Privacy policy",
      `Last updated: 2026-11-27. This page describes what ${SITE_NAME} actually stores. It is short because the site collects very little. The controller is Tirup Mehta, an individual in Gujarat, India.

- **No accounts, no login, no payment data.** The registry and API are anonymous.
- **Local preferences and state** are stored in your browser's localStorage: the theme, the haptic and click sound toggles, the changelog last visit date, the alerts popup dismissal time, the waitlist joined marker, your analytics choice, and PostHog's own entry holding a random visitor ID and session state. They stay on the device except the analytics ID, which is sent with events so repeat visits can be counted without identifying you. One sessionStorage counter stops the waitlist popup appearing immediately. The site sets no first party analytics or advertising cookies.
- **Analytics**: PostHog records page views, the referring page, campaign parameters, browser, operating system, device type, language, timezone, screen size, a random visitor ID, and a session ID, plus explicit events (model view, comparison view, best by task view, copied prompt, downloaded share card, completed waitlist signup, submitted model suggestion shape). It is configured without session recording, autocapture, heatmaps, surveys, feature flags, person profiles, advertising cookies or cross site tracking, and it honours Do Not Track. Form text is never sent. The browser talks to /ingest on this domain and the request is forwarded to PostHog Cloud (United States by default, EU region optional). PostHog sees the request's network metadata, which can include an IP address; the site disables GeoIP and the deployment enables PostHog's discard client IP setting so the address is not retained with events.
- **Your analytics choice**: the switch at ${SITE_URL}/privacy#your-analytics-choice stores a local opt out; ${SITE_URL}/privacy explains it. You can also send Do Not Track.
- **Waitlist**: if you submit the Model Alerts waitlist, the normalized email address, consent timestamp, and consent version are stored in the project's Postgres database. The legal basis is consent. It is used only to contact you about Model Alerts. No other field is collected. It is kept until you ask for deletion or the waitlist is closed.
- **Server logs**: requests pass through the hosting provider, which retains standard technical logs (IP, user agent, timestamp) for security and abuse prevention. A keyed hash of the client IP is used to rate limit the waitlist form; raw addresses are not stored in that table, and counter rows are deleted after one day.
- **Retention**: PostHog events follow the project's retention setting (one year at the time of writing). Host logs follow the provider's retention. Browser values last until you clear site data.
- **Rights and requests**: ask for access, correction, deletion, restriction, portability, or object to analytics by emailing ${CONTACT_EMAIL} or through ${SITE_URL}/contact, or open a private report at the GitHub security advisory page and say it is a privacy request. You can complain to your local data protection authority.
- **No advertising trackers, ad networks, or data sales.** Cloudflare and PostHog process usage data on the project's behalf under their data processing terms.

Terms of use: ${SITE_URL}/terms`
    )}

${resourceLinks("/privacy")}
`,
  }),
  "/terms": () => ({
    status: 200,
    body: `${frontMatter(
      "Terms of use",
      `Last updated: 2026-11-27. These terms cover the site at ${SITE_URL}, its API, feeds and downloads.

- **What it is**: an informational index of specifications published by AI laboratories, with a primary source and check date per record. It is not affiliated with any laboratory, does not host models or run inference, and is not engineering, legal, financial or procurement advice.
- **Free use and rate limit**: reading the site, API, feeds and Markdown views is free and needs no key. The API allows 600 requests per 60 second window per client, advertised in headers, with Retry-After on a 429. Cache responses and prefer /api/v1/changes for incremental sync.
- **Licence**: the code and dataset are MIT licensed; keep the copyright and permission notice. These terms add no restriction to rights the MIT licence grants. Keep source citations and check dates when republishing a substantial part, and do not present laboratory reported figures as independent results.
- **Third party marks**: model, laboratory, logo and benchmark names belong to their owners and are used only to identify what is described. Licence strings are the publisher's stated terms, not a legal conclusion.
- **Acceptable use**: no unlawful use, disruption, unauthorised access, rate limit evasion, or claims of endorsement; do not hide a figure's source, date, or the fact that a laboratory reported it.
- **No warranty**: provided as is and as available. Laboratories change prices, limits and models without notice. Check the primary source before relying on a figure, and expect no service level.
- **Liability**: to the extent permitted by law, no liability for indirect or consequential loss; liability otherwise limited to the amount paid, which is zero.
- **Changes**: terms may change with a new revision date; the version published at ${SITE_URL}/terms is the current one.
- **Law**: governed by the laws of India, with the courts of Gujarat, India. Mandatory consumer or data protection rights in your country are not removed.
- **Contact**: ${CONTACT_EMAIL} or ${SITE_URL}/contact. Security reports follow ${REPO_URL}/blob/main/SECURITY.md.`
    )}

${resourceLinks("/terms")}
`,
  }),
  "/alerts": () => ({
    status: 200,
    body: `${frontMatter(
      "Model Alerts",
      `Model Alerts is not shipped yet. The page collects a launch waitlist and
states that plainly; it does not send model-change notifications today.

- Waitlist page: ${SITE_URL}/alerts
- The waitlist stores one email address plus consent timestamp and version.
- What it will cover when it ships: new registry entries and specification
  changes across the ${DATASET_FACTS.labs} tracked laboratories.`
    )}

${resourceLinks("/alerts")}
`,
  }),
  "/cli": () => ({
    status: 200,
    body: `${frontMatter(
      "ModelRegistry CLI",
      `The official command-line client for this registry. Zero dependencies, Node 18+,
reading the same public JSON API a browser or agent uses. Free, read-only, no key.

The CLI ships in the repository as \`cli/index.mjs\`; the npm package metadata is
prepared but the package is not published to npm yet.

## Run it from a checkout

\`\`\`bash
git clone https://github.com/TirupMehta/ModelRegistry.git
node ModelRegistry/cli/index.mjs models --flagship-only
node ModelRegistry/cli/index.mjs model <id>
node ModelRegistry/cli/index.mjs changes --since YYYY-MM-DD
node ModelRegistry/cli/index.mjs health
node ModelRegistry/cli/index.mjs markdown /docs
\`\`\`

## Commands

- \`models\` - list records (\`--company\`, \`--category\`, \`--open-weights\`,
  \`--flagship-only\`, \`--latest-only\`)
- \`model <id>\` - one record with specs, pricing, license, verification, sources
- \`changes\` - changelog entries (\`--since\`, \`--until\`, \`--model\`, \`--company\`, \`--limit\`)
- \`health\` - dataset revision, oldest source check
- \`markdown [path]\` - Markdown view of any page (default \`/\`)
- Global: \`--json\`, \`--base-url <url>\`, \`--timeout <ms>\`

## Nothing to install

\`\`\`bash
curl -s ${SITE_URL}            # flagships table (curl is auto-detected)
curl -s ${SITE_URL}/api/v1/cli   # the same table, explicitly
curl -s ${SITE_URL}/latest       # newest releases
\`\`\`

Benchmark figures are lab-reported. \`lastVerifiedAt\` is a source-review date,
not a live availability signal.`
    )}

${resourceLinks("/cli")}
`,
  }),
  "/suggest": () => ({
    status: 200,
    body: `${frontMatter(
      "Suggest a model",
      `The suggestion form prepares a GitHub issue. It does not publish anything:
every record still goes through maintainer review and source checks.

- Form: ${SITE_URL}/suggest
- Issue tracker: https://github.com/TirupMehta/ModelRegistry/issues
- Contribution rules: https://github.com/TirupMehta/ModelRegistry/blob/main/CONTRIBUTING.md`
    )}

${resourceLinks("/suggest")}
`,
  }),
  "/changelog": () => {
    const entries = modelsData
      .flatMap((m) =>
        m.changeLog.map((e) => ({ ...e, modelId: m.id, modelName: m.name, companyName: m.companyName }))
      )
      .sort((a, b) => b.date.localeCompare(a.date) || a.modelName.localeCompare(b.modelName))
      .slice(0, 60)
    return listDocument(
      "/changelog",
      "Changelog",
      `Every dated change across the registry, newest first. The JSON equivalent is
\`/api/v1/changes?since=YYYY-MM-DD\`. Showing the ${entries.length} most recent
entries of ${modelsData.reduce((n, m) => n + m.changeLog.length, 0)}.`,
      ["Date", "Model", "Change"],
      entries.map((e) => [
        e.date,
        `[${e.modelName}](${SITE_URL}/models/${e.modelId})`,
        e.summary,
      ])
    )
  },
  "/flagships": () =>
    listDocument(
      "/flagships",
      "Current flagship by laboratory",
      "Exactly one primary general-purpose model per laboratory, as recorded in the registry, with the laboratory's newest release linked beside it when a different model shipped more recently.",
      ["Laboratory", "Flagship", "Released", "Context", "Pricing", "Latest release"],
      modelsData
        .filter((m) => m.isCompanyFlagship)
        .sort((a, b) => Object.keys(companies).indexOf(a.companyId) - Object.keys(companies).indexOf(b.companyId))
        .map((m) => {
          const latest = modelsData
            .filter((candidate) => candidate.companyId === m.companyId && candidate.isLatestCheckpoint && candidate.id !== m.id)
            .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))[0]
          return [
            m.companyName,
            `[${m.name}](${SITE_URL}/models/${m.id})`,
            m.releaseDate,
            m.contextWindowTokens > 0 ? m.contextWindow : "n/a",
            pricingLabel(m),
            latest ? `[${latest.name}](${SITE_URL}/models/${latest.id}) (${latest.releaseDate})` : "-",
          ]
        })
    ),
  "/pricing": () =>
    listDocument(
      "/pricing",
      "Pricing comparison",
      `Pricing as the laboratory publishes it. Default unit is USD per 1M tokens;
records marked per second use that billing unit. Provider listings can differ
and are not substituted here. A date in "Promo ends" is the day the laboratory
says the current promotional rate stops.`,
      ["Laboratory", "Model", "Input", "Output", "Unit", "Promo ends"],
      [...modelsData]
        .sort((a, b) => (isUsdPriced(a) ? a.pricing.input : Infinity) - (isUsdPriced(b) ? b.pricing.input : Infinity))
        .map((m) => [
          m.companyName,
          `[${m.name}](${SITE_URL}/models/${m.id})`,
          `${priceSymbol(m)}${m.pricing.input}`,
          `${priceSymbol(m)}${m.pricing.output}`,
          m.pricingUnit ? m.pricingUnit : "per 1M tokens",
          activePromo(m, new Date().toISOString().slice(0, 10))?.endsAt ?? "",
        ])
    ),
  "/context": () =>
    listDocument(
      "/context",
      "Context window comparison",
      `Context limits as published by each laboratory. Records with a descriptive
(non-token) window report 0 tokens and are listed last.`,
      ["Model", "Laboratory", "Context window", "Max output"],
      [...modelsData]
        .sort((a, b) => b.contextWindowTokens - a.contextWindowTokens)
        .map((m) => [
          `[${m.name}](${SITE_URL}/models/${m.id})`,
          m.companyName,
          m.contextWindow,
          m.maxOutputTokens,
        ])
    ),
  "/licenses": () =>
    listDocument(
      "/licenses",
      "Open weights and licenses",
      `Models whose weights can be downloaded, with the license the laboratory
states. Open weights do not imply OSI approval or unrestricted commercial use;
read the linked license.`,
      ["Model", "Laboratory", "License", "Pricing"],
      modelsData
        .filter((m) => m.openWeights)
        .map((m) => [
          `[${m.name}](${SITE_URL}/models/${m.id})`,
          m.companyName,
          m.license,
          pricingLabel(m),
        ])
    ),
  "/modalities": () =>
    listDocument(
      "/modalities",
      "Capability and modality matrix",
      "Which input and output modalities each tracked record supports.",
      ["Model", "Laboratory", "Modalities", "Category"],
      modelsData.map((m) => [
        `[${m.name}](${SITE_URL}/models/${m.id})`,
        m.companyName,
        m.modalities.join(", "),
        m.categoryLabel,
      ])
    ),
  "/timeline": () =>
    listDocument(
      "/timeline",
      "Release timeline",
      "Every tracked release, newest first, with the laboratory and verification status.",
      ["Released", "Model", "Laboratory", "Sources"],
      [...modelsData]
        .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))
        .map((m) => [
          m.releaseDate,
          `[${m.name}](${SITE_URL}/models/${m.id})`,
          m.companyName,
          `${(m.sources || []).length} source${(m.sources || []).length === 1 ? "" : "s"}`,
        ])
    ),
  "/retired": () =>
    listDocument(
      "/retired",
      "Retired and archived models",
      `Records the laboratories have withdrawn or superseded. They stay in the
registry so old citations still resolve; unknown slugs redirect to the owning
laboratory's current flagship.`,
      ["Model", "Laboratory", "Released", "Superseded by"],
      modelsData
        .filter((m) => m.verificationStatus === "retired")
        .map((m) => [
          `[${m.name}](${SITE_URL}/models/${m.id})`,
          m.companyName,
          m.releaseDate,
          m.supersededBy ? `[${m.supersededBy}](${SITE_URL}/models/${m.supersededBy})` : "n/a",
        ])
    ),
  "/companies": () =>
    listDocument(
      "/companies",
      "Laboratories",
      `The ${DATASET_FACTS.labs} laboratories tracked by the registry, with the number of
records and each laboratory's current flagship.`,
      ["Laboratory", "Records", "Flagship", "Page"],
      Object.values(companies)
        .map((c) => {
          const owned = modelsData.filter((m) => m.companyId === c.id)
          const flagship = owned.find((m) => m.isCompanyFlagship)
          return [
            c.name,
            String(owned.length),
            flagship ? `[${flagship.name}](${SITE_URL}/models/${flagship.id})` : "n/a",
            `[${SITE_URL}/companies/${c.id}](${SITE_URL}/companies/${c.id})`,
          ]
        })
        .sort((a, b) => a[0].localeCompare(b[0]))
    ),
}

function bestDocument(): MarkdownDocument {
  const answers = buildBestAnswers()
  const sections = answers
    .map((answer) => {
      const list = answer.entries
        .map((entry) => `${entry.rank}. [${entry.model.name}](${SITE_URL}/models/${entry.model.id}) - ${entry.value}`)
        .join("\n")
      const open = answer.openLeader
        ? `\nBest open-weights result: [${answer.openLeader.model.name}](${SITE_URL}/models/${answer.openLeader.model.id}) (${answer.openLeader.value}, rank ${answer.openLeader.rank} of ${answer.field}).\n`
        : ""
      return `## ${answer.question}

${answer.answer}

${list}
${open}
${answer.caveat}`
    })
    .join("\n\n")
  const body = `${frontMatter(
    "Which AI model is best for what?",
    `Each answer is the highest score on one named test among current models that all took that test, run by one independent evaluator (Artificial Analysis) with the same tasks and harness. Where the task count is small enough that a lead could be noise, the models that cannot be separated from the leader are counted. Dataset revision ${datasetRevision.datasetVersion}.`,
  )}

${sections}

## Specialist boards

${buildSpecialistBoards()
    .map((board) => {
      const leader = board.entries[0]
      return `- [${board.shortTitle}](${SITE_URL}${board.path}): ${board.title}. ${
        leader ? `${leader.model.name} leads at ${specialistLeadValue(board)} among ${board.entries.length} current models.` : "No published reading yet."
      }`
    })
    .join("\n")}

## What is the best AI model overall?

The highest overall score is the first answer above, but no model leads every test and the highest scorer is rarely the best value. Use the task closest to your work.

${resourceLinks("/best")}
`
  return { status: 200, body }
}

function bestTaskDocument(slug: string): MarkdownDocument | null {
  const answer = buildBestAnswers().find((a) => bestSlug(a.id) === slug)
  if (!answer) return null
  const leader = answer.entries[0]
  const open = answer.openLeader
    ? `\nBest open-weights result: [${answer.openLeader.model.name}](${SITE_URL}/models/${answer.openLeader.model.id}) (${answer.openLeader.value}, rank ${answer.openLeader.rank} of ${answer.field}).\n`
    : ""
  const body = `# ${bestPageTitle(answer)}

${answer.answer}

${leader ? `${leader.model.name} leads on ${answer.measure} (${leader.value}) among ${answer.field} current models. Independent results, not lab claims. Updated ${datasetRevision.revisedAt}.` : ""}

## Ranking

${table(
    ["Place", "Model", "Laboratory", "Value"],
    answer.entries.map((entry) => [
      String(entry.rank),
      `[${entry.model.name}](${SITE_URL}/models/${entry.model.id})`,
      entry.model.companyName,
      entry.value,
    ])
  )}
${open}
${answer.caveat}

Dataset revision ${datasetRevision.datasetVersion}, revised ${REVISED_LABEL}.

${resourceLinks(`/best/${slug}`)}
`
  return { status: 200, body }
}

function specialistBoardDocument(slug: string): MarkdownDocument | null {
  const board = specialistBoardBySlug(slug)
  if (!board) return null
  const leader = board.entries[0]
  const answer = leader
    ? `${leader.model.name} leads with ${specialistLeadValue(board)} on ${board.measure} among ${board.entries.length} current models with a published reading in this registry.`
    : `No current model has a published reading on ${board.measure} yet.`
  const headers = ["Place", "Model", "Laboratory", ...board.columns.map((column) => column.label)]
  const rows = board.entries.map((entry) => [
    String(entry.fieldRank),
    `[${entry.model.name}](${SITE_URL}/models/${entry.model.id})`,
    entry.model.companyName,
    ...board.columns.map((column) => specialistCell(entry, column)),
  ])
  const notes = board.entries
    .map((entry) => `- ${entry.model.name}: ${entry.sourceNote} As printed: ${entry.displayValue}.`)
    .join("\n")
  const body = `# ${board.title}

${answer}

${board.lead}

## Ranking

${table(headers, rows)}

Place counts only the models tracked here. ${board.caveat}

Source: [${board.sourceName}](${board.sourceUrl}), read ${board.retrievedAt}. Values are copied as the evaluator prints them; ModelRegistry does not reproduce the benchmark.

Evaluator notes:

${notes}

Dataset revision ${datasetRevision.datasetVersion}, revised ${REVISED_LABEL}.

${resourceLinks(board.path)}
`
  return { status: 200, body }
}

function insightsDocument(): MarkdownDocument {
  const claims = labClaimStory()
  const cost = costStory()
  const claimsLine =
    claims.total === 0
      ? "Laboratory figures still name Terminal-Bench 4.0; the independent ruler is 4.1, so no like-for-like pair is published yet."
      : `${claims.lowerCount} of ${claims.total} lab-reported Terminal-Bench scores are lower when run independently, by ${Math.abs(claims.meanGap)} points on average.`
  const costLine =
    cost.cheapestAbove50 && cost.priciest
      ? `${cost.cheapestAbove50.model.name} reaches an index of ${cost.cheapestAbove50.index} for $${cost.cheapestAbove50.costPerTask.toFixed(2)} per task; the most expensive model costs $${cost.priciest.costPerTask.toFixed(2)}.`
      : "Cost per task against the independent index."
  const body = `${frontMatter(
    "AI model insights",
    "Short, sourced data stories about AI models: how lab claims compare with independent runs, and what intelligence costs per task. Each comes with a CSV."
  )}

Updated ${datasetRevision.revisedAt}.

## Stories

- [Do AI labs' benchmark claims hold up?](${SITE_URL}/insights/lab-claims-vs-independent): ${claimsLine}
- [What does AI intelligence cost?](${SITE_URL}/insights/cost-of-intelligence): ${costLine}

${resourceLinks("/insights")}
`
  return { status: 200, body }
}

function labClaimsDocument(): MarkdownDocument {
  const story = labClaimStory()
  const body = `# Do AI labs' benchmark claims hold up?

${
  story.total === 0
    ? "Laboratory figures still name Terminal-Bench 4.0; the independent ruler is 4.1, so no like-for-like pair is published yet."
    : `${story.lowerCount} of ${story.total} lab-reported Terminal-Bench scores are lower when run independently, by ${Math.abs(story.meanGap)} points on average.`
}

| Model | Laboratory | Test | Lab-reported | Independent | Gap | Same version |
| --- | --- | --- | --- | --- | --- | --- |
${story.rows
  .map(
    (row) =>
      `| [${row.model.name}](${SITE_URL}/models/${row.model.id}) | ${row.model.companyName} | ${cell(row.test)} | ${row.lab} | ${row.independent} | ${row.gap} | ${row.likeForLike ? "yes" : "no"} |`
  )
  .join("\n")}

${resourceLinks("/insights/lab-claims-vs-independent")}
`
  return { status: 200, body }
}

function costDocument(): MarkdownDocument {
  const story = costStory()
  const body = `# What does AI intelligence cost?

${
  story.cheapestAbove50 && story.priciest
    ? `${story.cheapestAbove50.model.name} reaches an index of ${story.cheapestAbove50.index} for $${story.cheapestAbove50.costPerTask.toFixed(2)} per task; the most expensive model costs $${story.priciest.costPerTask.toFixed(2)}.`
    : "Cost per task against the independent index."
}

| Model | Laboratory | Intelligence index | Cost per task (USD) | Minutes per task | Index points per dollar | On cost frontier |
| --- | --- | --- | --- | --- | --- | --- |
${story.rows
  .map(
    (row) =>
      `| [${row.model.name}](${SITE_URL}/models/${row.model.id}) | ${row.model.companyName} | ${row.index} | $${row.costPerTask.toFixed(2)} | ${row.minutesPerTask} | ${Math.round(row.pointsPerDollar * 100) / 100} | ${row.onFrontier ? "yes" : "no"} |`
  )
  .join("\n")}

${resourceLinks("/insights/cost-of-intelligence")}
`
  return { status: 200, body }
}

function compareIndexDocument(): MarkdownDocument {
  const pairs = publishedComparisons(modelsData)
  return listDocument(
    "/compare",
    "Head to head comparisons",
    `Published model-versus-model comparisons, each built only where the two records share comparable evidence. ${pairs.length} comparisons are published; every other pairing is withheld rather than scored on mismatched tests.`,
    ["Comparison", "Laboratory A", "Laboratory B"],
    pairs.map(({ a, b }) => [
      `[${a.name} vs ${b.name}](${SITE_URL}${compareHref(a, b)})`,
      a.companyName,
      b.companyName,
    ])
  )
}

function scoreDocument(): MarkdownDocument {
  const standing = buildIndependentStanding(modelsData)
  const lineup = splitLineup(modelsData)
  const { boards, tests } = leaderboardStats(modelsData, { currentOnly: true })
  const disagreement = Math.round(standing.betweenTestSd)
  const contested = standing.rows.filter((row) => row.agreement === "contested").length
  const agreement = buildAgreement(standing.rows)
  const heldRows = standing.rows.filter((row) => row.heldOut)
  const heldCount = heldRows.length
  const beyondNoise = heldRows.filter((row) => row.heldOut!.reading !== "within-noise").length
  const privateCount = INDEPENDENT_BENCHMARKS.filter((info) => info.access === "private").length
  const publicCount = INDEPENDENT_BENCHMARKS.filter((info) => info.access === "public").length

  const rated = table(
    ["Tier", "Model", "Laboratory", "Score", "95% band", "Tests", "Coverage", "Spread", "Evidence", "Tests measured"],
    standing.rows.map((row) => [
      `Tier ${row.tier}`,
      `[${row.model.name}](${SITE_URL}/models/${row.model.id})`,
      row.model.companyName,
      String(row.standing),
      `${row.band[0]} to ${row.band[1]}`,
      String(row.cohorts),
      `${Math.round(row.coverage.share * 100)}%`,
      `${Math.round(row.spread)} points`,
      row.evidence,
      row.tests.join("; "),
    ])
  )

  const single = table(
    ["Model", "Laboratory", "Test", "Position", "Score"],
    standing.singleTest.map((row) => [
      `[${row.model.name}](${SITE_URL}/models/${row.model.id})`,
      row.model.companyName,
      row.test,
      `${row.rank} of ${row.of}`,
      row.score,
    ])
  )

  const superseded = table(
    ["Model", "Laboratory", "Released", "Replaced by"],
    lineup.superseded.map(({ model, successor }) => [
      `[${model.name}](${SITE_URL}/models/${model.id})`,
      model.companyName,
      model.releaseDate,
      successor ? `[${successor.name}](${SITE_URL}/models/${successor.id})` : "a later release",
    ])
  )

  const perTest = boards
    .map((board) =>
      [
        `### ${board.test} (${board.entries.length} models)`,
        "",
        table(
          ["Place", "Model", "Score", "Percentile"],
          board.entries.map((entry) => [
            String(entry.rank),
            `[${entry.model.name}](${SITE_URL}/models/${entry.model.id})`,
            entry.reading.score,
            entry.percentile.toFixed(0),
          ])
        ),
      ].join("\n")
    )
    .join("\n\n")

  const body = `# ModelRegistry Score, cross-test, ${SITE_NAME}

The ModelRegistry Score measures each result against a frozen reference for its own test and
combines them on one scale: 500 is the reference average, 100 points is one
reference standard deviation, and there is no ceiling. A score never changes
because another model was added. It is not a percentage correct and not a
prediction of quality. Only current models are ranked: ${lineup.superseded.length} records have been replaced in their role by a
later release from the same laboratory and are listed separately with their
successors.

- Score version: ${STANDING_VERSION}
- Models rated across tests: ${standing.rated} of ${standing.ranked} ranked
- Tests disagree by: ${disagreement} score points (pooled disagreement between a model's own tests; the 95% band is built from it)
- Contested rows: ${contested} of ${standing.rated} have tests that disagree by more than ${CONTESTED_SPREAD} points
- Cohorts behind the scores: ${tests}
- Calibration support: ${standing.calibrationSupport.tests} calibrated tests, a median of ${standing.calibrationSupport.medianReadings} reference readings each, weakest ${standing.calibrationSupport.weakestReadings}
- Dataset revision: ${datasetRevision.datasetVersion} (data revised ${REVISED_LABEL})

Two rows whose gap is inside their combined 95% band are placed in the same tier:
that is not a difference this page can defend.

## Current scores

${rated}

A model needs at least ${MIN_TESTS_FOR_STANDING} tests to receive a score. Spread is the
distance, in score points, between the model's best and worst test, so a large
spread means the tests tell different stories about the same model.

## Checks on the score

- **Public tests against private tests.** The evaluator keeps ${privateCount} of its tests private and publishes ${publicCount}. Each model's gap (private-test average minus public-test average, in score points, with a 95% band) is on its page and in /api/v1/standing. ${beyondNoise === 0 ? "No model's gap is larger than its band." : `${beyondNoise} of ${heldCount} models have a gap larger than their band.`}
- **A second evaluator.** Epoch AI's Epoch Capabilities Index (a different method on 50+ other benchmarks, never mixed into the score) covers ${agreement.covered} of ${agreement.rated} rated models. The two order them with a rank correlation of ${agreement.rho === null ? "n/a" : agreement.rho.toFixed(2)}, and ${agreement.pairs.same} of ${agreement.pairs.separable} pairs that both can tell apart are ordered the same way.
- **Human preference.** arena.ai's blind Text Arena board is dated ${ARENA_EVALUATOR.asOf}; the site blocks automated reads, so it is refreshed by hand.

## Models measured on one test

These records have a position, not a ModelRegistry Score. One test cannot corroborate
itself, so no cross-test number is published for them.

${single}

## Superseded, kept for the record

A superseded record keeps its dates, sources and readings. It is not ranked
against the current lineup because a reader choosing a model today cannot pick
it. Superseded is not retired: no laboratory has withdrawn these.

${superseded}

## Per-test tables

Each table is one test at one version, published only when at least
${MIN_COHORT_SIZE} current models share it. Percentile is the position inside that
cohort on a 0 to 100 scale.

${perTest}

## How the ModelRegistry Score is computed

1. Every reading is measured against a frozen reference for its own test. A
   percentage is put on a logit scale first; every test is then centred on the
   reference median and divided by the reference's robust spread (1.4826 x MAD).
   Scores from different tests are never compared as raw numbers.
2. A result far beyond the reference field grows only logarithmically (past 2.5
   standard deviations), so one extreme test cannot decide a score. Nothing is
   clipped, so the order of results is always kept.
3. The per-test values are summed with equal weight and divided by the number of
   tests plus one. That pulls a model reporting few tests toward the reference
   average, so reporting only your best tests never helps.
4. The result is placed on the score scale: 500 + 100 x (composite - reference
   mean) / reference sd. The reference constants are frozen and published at
   ${SITE_URL}/api/v1/standing, so every score can be recomputed. They change only
   when the evaluator publishes a new test or suite, never when a model is added.
5. A model is rated only with at least ${MIN_TESTS_FOR_STANDING} tests. With one test it keeps a
   position on that test and no ModelRegistry Score.
6. The 95% band comes from how far a model's own tests disagree. Two rows are in
   the same tier unless their gap exceeds the combined band.
7. Each row is refitted with one test removed at a time. A row that moves more
   than two places is labelled test dependent, and only where three or more
   tests exist, because a two-test row cannot be audited this way.

Ranking rule v${LEADERBOARD_VERSION}: same test, same version, at least ${MIN_COHORT_SIZE} models, or no
rank. ModelRegistry Score v${STANDING_VERSION}: at least ${MIN_TESTS_FOR_STANDING} tests, or no score.

${resourceLinks("/score")}
`
  return { status: 200, body }
}

function trustDocument(): MarkdownDocument {
  const standing = buildIndependentStanding(modelsData)
  const lineup = splitLineup(modelsData)
  const disagreement = Math.round(standing.betweenTestSd)

  const body = `# Can you trust ${SITE_NAME}?

${SITE_NAME} publishes a record only after it has been read from a primary
source. There is no draft tier and no partially published state: a model page
exists because its release date, context window, output limit, pricing, licence
and modalities were each read from a laboratory document and cited.

## How a record is published

1. A laboratory announcement or model card is read directly, not summarised from
   press coverage.
2. Every core field is cited to the document that supports it. A field with no
   source is left out rather than filled from another model in the same family.
3. The source and the date it was checked are attached to the record, and the
   dataset revision advances only when the data changes.

## What is deliberately not claimed

- No score is presented as independent. Every benchmark figure is published by
  the laboratory that built the model, and the record says so next to the number.
- No overall score exists to game upward. Rankings are one test at one version,
  and a ModelRegistry Score is published only for models with at least
  ${MIN_TESTS_FOR_STANDING} tests, together with the spread between them.
- No availability claim is made from a specification. A model being listed does
  not mean a provider is serving it.
- Nothing is ranked against a superseded record. ${lineup.superseded.length} records have been
  replaced in their role and are listed with their successors instead.

## The numbers a reader can check

- Tests disagree by about ${disagreement} score points across the rated models.
  That figure is printed next to the scores rather than hidden, and rows whose
  tests disagree by more than ${CONTESTED_SPREAD} points are labelled contested.
- ${standing.rated} of ${standing.ranked} ranked models have readings from more than one test.
  The rest keep a position on the one test they reported.
- Every table prints its cohort size. A table with fewer than ${MIN_COHORT_SIZE} models is not
  published.
- Every record carries its sources, per-field citations and a report-an-error link.

## What this site will not do

- Publish a figure with no source behind it.
- Compare two scores from different tests or versions.
- Give a ModelRegistry Score to a model measured on one test.
- Rank a superseded record against the current lineup.
- Take payment, sponsorship or editorial input.

## Corrections

A field is corrected when a primary source contradicts it, and the change is
recorded in the model's changelog and the public changelog. A record is removed
only for duplicates, hoaxes, or records that never had a verifiable official
source.

${resourceLinks("/trust")}
`
  return { status: 200, body }
}

/**
 * The Markdown mirror of /verify.
 *
 * Derived from the published manifest, not hand-written, so the digests in the
 * Markdown cannot drift from the ones the site shows or the ones the signature
 * covers. A null manifest is a real state (the file is generated), and it is
 * reported as a fact rather than as an empty table.
 */
function verifyDocument(): MarkdownDocument {
  const read = (rel: string) => path.join(process.cwd(), "public", "verify", rel)
  let manifest: {
    snapshotVersion: string
    schemaVersion: string
    datasetVersion: string
    revisedAt: string
    recordCount: number
    files: { path: string; sha256: string; bytes: number }[]
    canonicalDataset: { sha256: string; records: number }
    scores: { sha256: string; methodVersion: string; models: number }
    rootSha256: string
  } | null = null
  let signed = false
  try {
    manifest = JSON.parse(fs.readFileSync(read("manifest.json"), "utf8"))
    signed = fs.existsSync(read("manifest.sig"))
  } catch {
    // Workers (OpenNext) has no filesystem for public/: fall back to the
    // same committed manifest bundled at build time. The signature file is
    // committed alongside it (scripts/sign-snapshot.mjs regenerates both),
    // so a bundled manifest means a signed one.
    manifest = (snapshotManifestJson ?? null) as NonNullable<typeof manifest>
    signed = manifest !== null
  }

  if (!manifest) {
    return {
      status: 200,
      body: `# Verify the ${SITE_NAME} snapshot

No snapshot manifest is published for this deployment, so there is nothing here
to check yet.

${resourceLinks("/verify")}
`,
    }
  }

  const files =
    manifest.files.length > 0
      ? `## Files covered

${table(["Path", "Bytes", "SHA-256"], manifest.files.map((file) => [file.path, String(file.bytes), file.sha256]))}`
      : ""

  const body = `# Verify the ${SITE_NAME} snapshot

${SITE_NAME} publishes a SHA-256 hash of every dataset file and signs the snapshot
root with Ed25519. Anyone can check that the numbers on this site are the numbers
in the published files, without trusting the site to tell the truth about itself.

## Current snapshot

- Dataset version: ${manifest.datasetVersion} (revised ${manifest.revisedAt})
- Snapshot format: ${manifest.snapshotVersion}, schema version ${manifest.schemaVersion}
- Records: ${manifest.recordCount}
- Files hashed: ${manifest.files.length}
- Canonical dataset SHA-256: ${manifest.canonicalDataset.sha256}
- ModelRegistry Score SHA-256: ${manifest.scores.sha256} (method version ${manifest.scores.methodVersion}, ${manifest.scores.models} models rated)
- Snapshot root SHA-256: ${manifest.rootSha256}
- Signature: ${signed ? "Ed25519, detached (manifest.sig)" : "unsigned"}

The manifest is generated from the dataset revision date, never from a build
clock, so the same data always produces the same bytes. Change one byte and both
the file hash and the root hash change.

${files}

## Verify in one command

From a clone of the repository, with no dependencies installed and no network
access:

\`\`\`
node scripts/verify-snapshot.mjs
\`\`\`

It re-hashes every file the manifest lists, recomputes the root from the manifest
body, and checks the signature against the published public key. Exit code 0 means
every check passed.

## Verify without this codebase

\`\`\`
# 1. each file hash must match manifest.json -> files[].sha256
sha256sum data/models.ts

# 2. the root is SHA-256 over the canonical JSON of the manifest with the
#    rootSha256 key removed (keys sorted, no whitespace)

# 3. the signature covers the root hash as UTF-8 text, with no trailing newline
printf %s "${manifest.rootSha256}" > root-sha256.txt
openssl pkeyutl -verify -pubin -inkey modelregistry-pubkey.pem \\
  -rawin -in root-sha256.txt -sigfile manifest.sig.raw
\`\`\`

Published artifacts: ${pageUrl("/verify/manifest.json")},
${pageUrl("/verify/manifest.sig")}, and
${SITE_URL}/.well-known/modelregistry-pubkey.pem. The schema the records are
validated against is ${pageUrl("/schema/model-v1.json")}.

## What this proves, and what it does not

A valid signature proves the manifest was signed by the holder of the private key
and has not changed since. The file hashes prove the dataset files are the ones the
manifest describes. Together they rule out quiet edits to a published record.

They do not prove a fact is correct. A model page is only as good as the primary
source it cites, which is why every record links its sources and its last check
date. Verification answers "is this the published data", not "is the published
data right".

${resourceLinks("/verify")}
`
  return { status: 200, body }
}

/**
 * The Markdown mirror of /irt. Generated from the same committed scores the page
 * reads, so the two cannot disagree about a rank or an interval.
 */
function irtDocument(): MarkdownDocument {
  const bySlug = new Map(modelsData.map((model) => [model.id, model]))
  const rows = IRT_SCORES.map((row, index) => [
    String(index + 1),
    bySlug.get(row.slug)?.name ?? row.slug,
    row.index.toFixed(1),
    `${row.ci90[0].toFixed(1)} to ${row.ci90[1].toFixed(1)}`,
    String(row.observations),
    row.confidenceStatus,
  ])
  const excluded = IRT_COHORTS.filter((cohort) => cohort.status !== "kept")
  const excludedTable =
    excluded.length > 0
      ? `## Cohorts excluded from the fit

${table(
  ["Test", "Domain", "Mode", "Models", "Status"],
  excluded.map((cohort) => [cohort.benchmarkId, cohort.domain, cohort.toolMode, String(cohort.models), cohort.status]),
)}`
      : ""

  const body = `# IRT ability board

A second opinion, not a replacement. This board fits a regularized 2-parameter
item response theory model to the benchmark results the registry already holds.
The ModelRegistry Score at ${pageUrl("/score")} is unchanged and unaffected: the
two are published side by side and neither is an input to the other.

- Method: ${IRT_METHOD.name}, version ${IRT_METHOD.version}
- As of: ${IRT_METHOD.asOf}
- Models scored: ${IRT_COUNTS.scoredModels} from ${IRT_COUNTS.fittedObservations} fitted observations across ${IRT_COUNTS.keptCohorts} cohorts
- Scale: ${IRT_METHOD.scale.mean} + ${IRT_METHOD.scale.sd} x ability, clamped to 0 to 100, with a 90% interval
- Anchored: ${Object.keys(IRT_METHOD.anchors).join(", ")}

## Ability and interval

Rows are ordered by the index. Two models whose intervals overlap are not
separated by this evidence. "Tests" counts the benchmark results the fit used.

${table(["#", "Model", "IRT index", "90% interval", "Tests", "Evidence"], rows)}

${excludedTable}

## How the fit decides

Every result is normalized to its own test's floor and ceiling. The model
estimates each model's ability and each test's difficulty and discrimination from
the results that model actually produced. A result a model never produced
contributes nothing.

Weakly informative priors keep the estimate finite: ability near zero, log
discrimination near zero, difficulty near zero. A model with two easy results
cannot outrank a model with fifteen hard ones. A test enters the fit only if at
least four models took it, it has been touched within a year, fewer than a quarter
of its results sit at the ceiling, and it is not a legacy test.

A tool-assisted run and a bare run of the same benchmark are separate tests and
are never merged.

## What this board does not claim

- It does not replace the ModelRegistry Score, and it does not change it.
- It does not turn one test into an ability estimate.
- It does not rank two models whose intervals overlap as if the order were known.
- It does not treat a tool-assisted run and a bare run as the same test.

${resourceLinks("/irt")}
`
  return { status: 200, body }
}

function compareDocument(slug: string): MarkdownDocument | null {
  const pair = resolveComparison(slug, modelsData)
  if (!pair) return null

  const { a, b } = pair
  const comparison = buildComparison(a, b)
  const path = compareHref(a, b)

  const facts = table(
    ["Fact", a.name, b.name],
    comparison.facts.map((fact) => [fact.label, fact.a, fact.b])
  )

  const differences = comparison.differences.length
    ? table(
        ["Difference", a.name, b.name, "Gap"],
        comparison.differences.map((row) => [row.label, row.a, row.b, row.delta])
      )
    : "No material difference was found on the axes this registry tracks."

  const benchmarks = comparison.benchmarks.length
    ? table(
        ["Test", a.name, b.name, "Lead"],
        comparison.benchmarks.map((row) => [
          row.label,
          row.a,
          row.b,
          row.edge === "tie" ? "tie" : row.edge === "a" ? a.name : b.name,
        ])
      )
    : "No shared benchmark at the same version, so no performance comparison is published."

  const body = `# ${a.name} vs ${b.name}

${comparison.summary}

## Material differences

${differences}

## Specifications

${facts}

## Benchmarks

${benchmarks}

${comparison.evidenceNote}

## Choose ${a.name} when

${comparison.pickA.map((item) => `- ${item}`).join("\n")}

## Choose ${b.name} when

${comparison.pickB.map((item) => `- ${item}`).join("\n")}

## Sources

- [${a.name}](${SITE_URL}/models/${a.id}), ${a.companyName}, released ${a.releaseDate}
- [${b.name}](${SITE_URL}/models/${b.id}), ${b.companyName}, released ${b.releaseDate}

Both records are current. This page compares one output class only: a model is
never paired with a product that produces something else.

${resourceLinks(path)}
`
  return { status: 200, body }
}

function notFoundDocument(path: string, reason?: string): MarkdownDocument {
  const safePath = path.replace(/[\r\n]/g, "").slice(0, 200)
  const body = `# 404 - Page not found

\`${safePath}\` is not a route on ${SITE_NAME}. ${reason ?? "Nothing is published at this path."}

## Where to go next

- Homepage: ${SITE_URL}/
- API reference and endpoint list: ${SITE_URL}/docs
- Sitemap (every indexable URL): ${SITE_URL}/sitemap.xml
- llms.txt (compact site guide for agents): ${SITE_URL}/llms.txt
- Full model matrix: ${SITE_URL}/llms-full.txt
- JSON API, all records: ${SITE_URL}/api/v1/models
- OpenAPI description: ${SITE_URL}/openapi.json

## If you expected a page here

- Model pages use \`/models/{id}\` and ids are stable kebab-case. List valid ids
  from \`${SITE_URL}/api/v1/models\` (or \`?company=<lab>\` to narrow).
- Laboratory pages use \`/companies/{id}\`; ids are listed at
  \`${SITE_URL}/api/v1/models\` under \`companies[]\`.
- API paths that do not exist return a JSON 404 with a machine-readable
  \`code\`, a \`hint\`, and the endpoint list - never an HTML error page.
`
  return { status: 404, body }
}

/**
 * Resolve a pathname to a Markdown document.
 *
 * Unknown paths deliberately return a 404 status so an agent sees the same
 * truth a browser sees, with a body it can parse instead of an HTML shell.
 */
/**
 * llms.txt directive at the top of every Markdown document. Audits look for
 * the directive in the first part of the document; the resource links at the
 * bottom are too late for a reader (or a checker) that stops early. Documents
 * that already name llms.txt near the top are left untouched.
 */
function withLlmsDirective(doc: MarkdownDocument): MarkdownDocument {
  if (!doc.body.startsWith("# ") || doc.body.slice(0, 400).includes("/llms.txt")) return doc
  const nl = doc.body.indexOf("\n")
  if (nl === -1) return doc
  const line = `\n> Machine-readable site guide: [llms.txt](${SITE_URL}/llms.txt) · Full matrix: [llms-full.txt](${SITE_URL}/llms-full.txt)\n`
  return { ...doc, body: doc.body.slice(0, nl) + line + doc.body.slice(nl) }
}

export function renderMarkdown(pathname: string): MarkdownDocument {
  const raw = (pathname || "/").split("?")[0].split("#")[0]
  const normalized = raw.length > 1 && raw.endsWith("/") ? raw.slice(0, -1) : raw
  // `.md` URL variant: /docs.md renders the /docs document. Skill artifacts
  // (/skill.md, .../SKILL.md) are files, not page variants, and never reach
  // this resolver - this guard keeps them out if one is passed directly.
  const stripped =
    /\.md$/i.test(normalized) && !/(^|\/)skill\.md$/i.test(normalized)
      ? normalized.replace(/\.md$/i, "")
      : normalized
  const path = stripped === "" ? "/" : stripped

  const staticPage = Object.hasOwn(STATIC_PAGES, path) ? STATIC_PAGES[path] : undefined
  if (staticPage) return withLlmsDirective(staticPage())

  const modelMatch = /^\/models\/([^/]+)$/.exec(path)
  if (modelMatch) {
    const doc = modelDocument(decodeURIComponent(modelMatch[1]))
    return withLlmsDirective(doc ?? notFoundDocument(path, "No tracked model has that id."))
  }

  const companyMatch = /^\/companies\/([^/]+)$/.exec(path)
  if (companyMatch) {
    const doc = companyDocument(decodeURIComponent(companyMatch[1]))
    return withLlmsDirective(doc ?? notFoundDocument(path, "No tracked laboratory has that id."))
  }

  const bestMatch = /^\/best\/([^/]+)$/.exec(path)
  if (bestMatch) {
    const slug = decodeURIComponent(bestMatch[1])
    const doc = specialistBoardDocument(slug) ?? bestTaskDocument(slug)
    return withLlmsDirective(doc ?? notFoundDocument(path, "No best-by-task page has that slug."))
  }

  const compareMatch = /^\/compare\/([^/]+)$/.exec(path)
  if (compareMatch) {
    const doc = compareDocument(decodeURIComponent(compareMatch[1]))
    return withLlmsDirective(
      doc ?? notFoundDocument(path, "That comparison is not published, or the pair is no longer comparable.")
    )
  }

  return withLlmsDirective(notFoundDocument(path))
}
