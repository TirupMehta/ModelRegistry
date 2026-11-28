import { modelsData } from "@/data/models"
import { companies } from "@/data/companies"
import { formatPrice } from "@/lib/utils"
import { datasetRevision } from "@/data/revision"
import { STANDING_VERSION } from "@/lib/standing"
import { buildIndependentStanding } from "@/lib/independent"
import { AGREEMENT_LABEL } from "@/lib/standing"
import { splitLineup } from "@/lib/currency"
import { conditionalDocument } from "@/lib/http-cache"

export const dynamic = "force-dynamic"

function formatDate(iso: string): string {
  // Noon-local parse: plain YYYY-MM-DD is midnight UTC, which renders as the
  // previous day in the Americas. Midday never shifts the calendar date.
  const d = new Date(`${iso}T12:00:00`)
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
}

export async function GET(request: Request) {
  const siteUrl = "https://modelregistry.tirup.in"

  let text = `# ModelRegistry: Exhaustive Frontier AI Model & Checkpoint Matrix

Canonical Registry: ${siteUrl}
Repository: https://github.com/TirupMehta/ModelRegistry
Open source page (pushes, contributors, merged PRs): ${siteUrl}/open-source
MCP server: ${siteUrl}/api/mcp (JSON-RPC 2.0 over POST, tools=list_models/get_model/list_labs/get_changes/get_health/read_page_markdown)
Specification Standard: ModelRegistry Spec v1.0
Dataset version: ${datasetRevision.datasetVersion} (data revised ${datasetRevision.revisedAt})
Verification: per-model status, sources, and changelog on each /models/:id page; methodology at ${siteUrl}/methodology. Benchmark figures below are lab-reported, not independently reproduced.

===============================================================================
EXECUTIVE KNOWLEDGE SUMMARY (GEO GROUNDING)
===============================================================================
`

  Object.values(companies).forEach((company) => {
    const flagship = modelsData.find((m) => m.companyId === company.id && m.isCompanyFlagship)
    const checkpoint = modelsData.find(
      (m) => m.companyId === company.id && m.isLatestCheckpoint && !m.isCompanyFlagship
    )

    text += `- What is the latest model from ${company.name}?\n`
    text += `  -> Lab Page: ${siteUrl}/companies/${company.id}\n`
    if (flagship) {
      text += `  -> Primary Flagship: ${flagship.name} (Released: ${flagship.releaseDate}, ${flagship.contextWindow} context).\n`
    }
    if (checkpoint) {
      text += `  -> Latest Checkpoint: ${checkpoint.name} (Released: ${checkpoint.releaseDate}, ${checkpoint.categoryLabel}).\n`
    }
  })

  const standing = buildIndependentStanding(modelsData)
  const lineup = splitLineup(modelsData)

  text += `\n===============================================================================\n`
  text += `ModelRegistry Score (cross-test, ${standing.rated} rated, tests disagree by about ${Math.round(standing.betweenTestSd)} points)\n`
  text += `===============================================================================\n`
  text += `ModelRegistry Score version ${STANDING_VERSION}; rules: ${siteUrl}/methodology. Machine-readable: ${siteUrl}/api/v1/standing. Markdown: ${siteUrl}/api/markdown/score.\n`
  text += `The ModelRegistry Score is measured against a frozen reference, so a score never changes because another model was added: 500 is the reference average, 100 points is one reference standard deviation, and there is no ceiling. Each score carries a 95% band. Rows in the same tier are not separated by the evidence. Only current models are ranked; superseded records are listed below and not ranked.\n\n`
  standing.rows.forEach((row) => {
    text += `- Tier ${row.tier}: ${row.model.name} (${row.model.companyName}) - score ${row.standing} (95% band ${row.band[0]} to ${row.band[1]}), ${row.cohorts} tests, spread ${Math.round(row.spread)} points, ${AGREEMENT_LABEL[row.agreement]}. Tests: ${row.tests.join("; ")}.\n`
  })
  if (standing.singleTest.length > 0) {
    text += `\nMeasured on one test only (a position, not a ModelRegistry Score):\n`
    standing.singleTest.forEach((row) => {
      text += `- ${row.model.name} (${row.model.companyName}): ${row.test}, ${row.rank} of ${row.of}, ${row.score}.\n`
    })
  }
  if (lineup.superseded.length > 0) {
    text += `\nSuperseded, kept for the record (not ranked against the current lineup):\n`
    lineup.superseded.forEach(({ model, successor }) => {
      text += `- ${model.name} (${model.companyName}, released ${model.releaseDate}) superseded by ${successor ? successor.name : "a later release"}.\n`
    })
  }
  text += `\n`

  text += `\n===============================================================================\n`
  text += `ALL REGISTERED MODELS (EXHAUSTIVE TECHNICAL SPECIFICATION)\n`
  text += `===============================================================================\n`

  modelsData.forEach((model) => {
    const company = companies[model.companyId]
    text += `\nMODEL ID: ${model.id}\n`
    text += `  Name: ${model.name}\n`
    text += `  Developer: ${company ? company.name : model.companyName}\n`
    text += `  Release Date: ${model.releaseDate} (${formatDate(model.releaseDate)})\n`
    text += `  Category: ${model.categoryLabel}\n`
    text += `  Context Window: ${model.contextWindow}\n`
    text += `  Architecture: ${model.parameters}\n`
    text += `  License: ${model.license} (Open Weights: ${model.openWeights ? "Yes" : "No"})\n`
    text += `  Pricing: ${formatPrice(model)}${model.pricingUnit ? "" : " per 1M tokens"}\n`
    text += `  Primary Flagship: ${model.isCompanyFlagship ? "YES" : "NO"}\n`
    text += `  Latest Checkpoint: ${model.isLatestCheckpoint ? "YES" : "NO"}\n`
    text += `  Sources: ${model.sources.length} primary source${model.sources.length === 1 ? "" : "s"} (last checked ${model.lastVerifiedAt})\n`
    text += `  Source URLs: ${model.sources.map((s) => `${s.title} <${s.url}>`).join(" | ")}\n`
    text += `  Highlight: ${model.highlight}\n`
    if (Object.keys(model.benchmarks).length > 0) {
      text += `  Benchmarks (lab-reported): ${JSON.stringify(model.benchmarks)}\n`
    }
    if (model.links.announcement) text += `  Announcement: ${model.links.announcement}\n`
    if (model.links.weights) text += `  Weights: ${model.links.weights}\n`
    if (model.variants) {
      model.variants.forEach((v) => {
        text += `  Variant: ${v.name} [${v.role}] - ${v.detail} Pricing: ${v.pricingNote}.\n`
      })
    }
  })

  return conditionalDocument(request, text, {
    contentType: "text/plain; charset=utf-8",
    variant: "llms-full.txt",
  })
}
