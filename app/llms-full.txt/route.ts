import { modelsData } from "@/data/models"
import { companies } from "@/data/companies"
import { formatPriceLong } from "@/lib/utils"
import { datasetRevision } from "@/data/revision"
import { STANDING_VERSION } from "@/lib/standing"
import { buildIndependentStanding } from "@/lib/independent"
import { AGREEMENT_LABEL } from "@/lib/standing"
import { splitLineup } from "@/lib/currency"
import { activePromo } from "@/lib/promo"
import { conditionalDocument } from "@/lib/http-cache"

export const dynamic = "force-dynamic"

function formatDate(iso: string): string {
  // Noon-local parse: plain YYYY-MM-DD is midnight UTC, which renders as the
  // previous day in the Americas. Midday never shifts the calendar date.
  const d = new Date(`${iso}T12:00:00`)
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
}

function link(label: string, url: string): string {
  return `[${label.replace(/[\[\]]/g, "")}](${url})`
}

export async function GET(request: Request) {
  const siteUrl = "https://modelregistry.tirup.in"
  const today = new Date().toISOString().slice(0, 10)

  let text = `# ModelRegistry: Exhaustive Frontier AI Model & Checkpoint Matrix

> An open, source-linked registry of frontier AI model specifications: context windows, pricing, release dates, licences and lab-reported benchmarks, with a primary source and a check date on every record.
>
> This file is larger than 100 KB and may be truncated by some tools. The index of everything in it is [llms.txt](${siteUrl}/llms.txt); the same records are available as JSON at [${siteUrl}/api/v1/models](${siteUrl}/api/v1/models).

Canonical registry: [${siteUrl}](${siteUrl}) · Repository: [github.com/TirupMehta/ModelRegistry](https://github.com/TirupMehta/ModelRegistry) · [Open source activity](${siteUrl}/open-source) · MCP server: [${siteUrl}/api/mcp](${siteUrl}/api/mcp) (JSON-RPC 2.0 over POST; tools: list_models, get_model, list_labs, get_changes, get_health, read_page_markdown)

- **Specification standard:** ModelRegistry Spec v1.0
- **Dataset version:** ${datasetRevision.datasetVersion} (data revised ${datasetRevision.revisedAt})
- **Verification:** per-model status, sources, and changelog on each model page (linked below, \`.md\` variants); rules at [${siteUrl}/methodology.md](${siteUrl}/methodology.md). Benchmark figures below are lab-reported, not independently reproduced.
- **Skill:** [${siteUrl}/skill.md](${siteUrl}/skill.md)

## Executive summary

`

  Object.values(companies).forEach((company) => {
    const flagship = modelsData.find((m) => m.companyId === company.id && m.isCompanyFlagship)
    const checkpoint = modelsData.find(
      (m) => m.companyId === company.id && m.isLatestCheckpoint && !m.isCompanyFlagship
    )

    text += `### ${company.name}\n\n`
    text += `- Lab page: ${link(`${siteUrl}/companies/${company.id}.md`, `${siteUrl}/companies/${company.id}.md`)}\n`
    if (flagship) {
      text += `- **Primary flagship:** [${flagship.name}](${siteUrl}/models/${flagship.id}.md) (released ${flagship.releaseDate}, ${flagship.contextWindow} context)\n`
    }
    if (checkpoint) {
      text += `- **Latest checkpoint:** [${checkpoint.name}](${siteUrl}/models/${checkpoint.id}.md) (released ${checkpoint.releaseDate}, ${checkpoint.categoryLabel})\n`
    }
    text += `\n`
  })

  const standing = buildIndependentStanding(modelsData)
  const lineup = splitLineup(modelsData)

  text += `## ModelRegistry Score\n\n`
  text += `Cross-test score: ${standing.rated} models rated; tests disagree by about ${Math.round(standing.betweenTestSd)} points. Version ${STANDING_VERSION}; rules: [${siteUrl}/methodology.md](${siteUrl}/methodology.md). Machine-readable: [${siteUrl}/api/v1/standing](${siteUrl}/api/v1/standing). Markdown: [${siteUrl}/api/markdown/score](${siteUrl}/api/markdown/score).\n\n`
  text += `The ModelRegistry Score is measured against a frozen reference, so a score never changes because another model was added: 500 is the reference average, 100 points is one reference standard deviation, and there is no ceiling. Each score carries a 95% band. Rows in the same tier are not separated by the evidence. Only current models are ranked; superseded records are listed below and not ranked.\n\n`
  standing.rows.forEach((row) => {
    text += `- Tier ${row.tier}: [${row.model.name}](${siteUrl}/models/${row.model.id}.md) (${row.model.companyName}) - score ${row.standing} (95% band ${row.band[0]} to ${row.band[1]}), ${row.cohorts} tests, spread ${Math.round(row.spread)} points, ${AGREEMENT_LABEL[row.agreement]}. Tests: ${row.tests.join("; ")}.\n`
  })
  if (standing.singleTest.length > 0) {
    text += `\nMeasured on one test only (a position, not a ModelRegistry Score):\n\n`
    standing.singleTest.forEach((row) => {
      text += `- [${row.model.name}](${siteUrl}/models/${row.model.id}.md) (${row.model.companyName}): ${row.test}, ${row.rank} of ${row.of}, ${row.score}.\n`
    })
  }
  if (lineup.superseded.length > 0) {
    text += `\nSuperseded, kept for the record (not ranked against the current lineup):\n\n`
    lineup.superseded.forEach(({ model, successor }) => {
      text += `- [${model.name}](${siteUrl}/models/${model.id}.md) (${model.companyName}, released ${model.releaseDate}) superseded by ${successor ? `[${successor.name}](${siteUrl}/models/${successor.id}.md)` : "a later release"}.\n`
    })
  }
  text += `\n`

  text += `## All registered models\n\n`
  text += `Exhaustive technical specifications for every record, including variants. Pricing is printed with its promotional end date where the laboratory publishes one. Benchmarks are lab-reported.\n`

  modelsData.forEach((model) => {
    const company = companies[model.companyId]
    const promo = activePromo(model, today)
    const promoNote = promo ? ` (promotional rate ends ${promo.endsAt})` : ""
    text += `\n### ${model.name} (${model.companyName})\n\n`
    text += `- **Record id:** \`${model.id}\`\n`
    text += `- **Page:** ${link(`${siteUrl}/models/${model.id}.md`, `${siteUrl}/models/${model.id}.md`)}\n`
    text += `- **Laboratory:** ${company ? link(company.name, `${siteUrl}/companies/${company.id}.md`) : model.companyName}\n`
    text += `- **Release date:** ${model.releaseDate} (${formatDate(model.releaseDate)})\n`
    text += `- **Category:** ${model.categoryLabel}\n`
    text += `- **Context window:** ${model.contextWindow}\n`
    text += `- **Architecture:** ${model.parameters}\n`
    text += `- **License:** ${model.license} (open weights: ${model.openWeights ? "yes" : "no"})\n`
    text += `- **Pricing:** ${formatPriceLong(model)}${model.pricingUnit ? "" : " per 1M tokens"}${promoNote}\n`
    text += `- **Primary flagship:** ${model.isCompanyFlagship ? "yes" : "no"}\n`
    text += `- **Latest checkpoint:** ${model.isLatestCheckpoint ? "yes" : "no"}\n`
    text += `- **Highlight:** ${model.highlight}\n`
    const benchEntries = Object.entries(model.benchmarks ?? {})
    if (benchEntries.length > 0) {
      text += `- **Benchmarks (lab-reported):**\n\n`
      text += `  | Benchmark | Score |\n  | --- | --- |\n`
      benchEntries.forEach(([k, v]) => {
        text += `  | ${k.replace(/\|/g, "\\|")} | ${String(v).replace(/\|/g, "\\|")} |\n`
      })
      text += `\n`
    } else {
      text += `- **Benchmarks (lab-reported):** none published for this record.\n`
    }
    text += `- **Sources:** ${model.sources.length} primary source${model.sources.length === 1 ? "" : "s"} (last checked ${model.lastVerifiedAt}):\n`
    model.sources.forEach((s) => {
      text += `  - ${link(s.title, s.url)} (${s.publisher}, ${s.sourceType}, accessed ${s.accessedAt})\n`
    })
    if (model.links.announcement) text += `- **Announcement:** ${link(model.links.announcement, model.links.announcement)}\n`
    if (model.links.weights) text += `- **Weights:** ${link(model.links.weights, model.links.weights)}\n`
    if (model.variants) {
      model.variants.forEach((v) => {
        text += `- **Variant:** ${v.name} [${v.role}] - ${v.detail} Pricing: ${v.pricingNote}.\n`
      })
    }
    text += `\n`
  })

  text += `## Index\n\n`
  text += `- Compact site guide: [llms.txt](${siteUrl}/llms.txt)\n`
  text += `- API reference: [${siteUrl}/docs.md](${siteUrl}/docs.md)\n`
  text += `- JSON API: [${siteUrl}/api/v1/models](${siteUrl}/api/v1/models)\n`
  text += `- OpenAPI 3.1: [${siteUrl}/openapi.json](${siteUrl}/openapi.json)\n`
  text += `- Skill: [${siteUrl}/skill.md](${siteUrl}/skill.md)\n`
  text += `- Sitemap: [${siteUrl}/sitemap.xml](${siteUrl}/sitemap.xml)\n`

  return conditionalDocument(request, text, {
    contentType: "text/plain; charset=utf-8",
    variant: "llms-full.txt",
  })
}
