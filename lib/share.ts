import type { Metadata } from "next"
import { modelsData } from "@/data/models"
import { companies } from "@/data/companies"
import { datasetRevision } from "@/data/revision"
import { independentRecords, type SpecialistBoardId } from "@/data/independent-benchmarks"
import { buildIndependentStanding } from "@/lib/independent"
import { buildSpecialistBoard, specialistLeadValue } from "@/lib/specialist"
import { IRT_SCORES } from "@/data/irt-scores"
import { SITE_NAME, SITE_URL } from "@/lib/site"
import { ANALYTICS_CACHE_SECONDS } from "@/lib/analytics-types"
import { buildBestAnswers, bestSlug } from "@/lib/best"
import { publishedComparisons } from "@/lib/seo"

/**
 * Share previews: one place that decides what Open Graph and Twitter say for a
 * route, so no page can ship text without an image or inherit another page's
 * title. Every number on a card comes from the dataset at render time, never
 * from a hard-coded string.
 */

export interface PageCard {
  kicker: string
  title: string
  blurb: string
  big: string
  bigLabel: string
  lines: string[]
}

const newest = () => [...modelsData].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))[0]

function changelogCount(): number {
  return modelsData.reduce((n, m) => n + m.changeLog.length, 0)
}

/** Page cards keyed by route path. Values are derived from the data. */
export function pageCard(path: string): PageCard | null {
  const labs = Object.keys(companies).length
  const models = modelsData.length
  const open = modelsData.filter((m) => m.openWeights).length
  const flagships = modelsData.filter((m) => m.isCompanyFlagship).length
  const retired = modelsData.filter((m) => m.verificationStatus === "retired").length
  const rev = datasetRevision.revisedAt
  const base = (kicker: string, title: string, blurb: string, big: string, bigLabel: string, lines: string[]): PageCard => ({
    kicker,
    title,
    blurb,
    big,
    bigLabel,
    lines,
  })
  switch (path) {
    case "/about":
      return base("About", "About ModelRegistry", "An open, source-linked record of frontier AI models.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/alerts":
      return base("Alerts", "Model alerts waitlist", "Join the waitlist for model-change alerts.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/analytics":
      return base(
        "Analytics",
        "Site analytics",
        "Aggregate traffic to the registry, read from PostHog.",
        `${Math.round(ANALYTICS_CACHE_SECONDS / 60)} min`,
        "Refresh window",
        ["No profiles", "No session recording"],
      )
    case "/best":
      return base("Best by task", "Best AI model by task", "The highest independent score on each named test among current models.", String(independentRecords.length), "Models tested", ["Independent results", `Revised ${rev}`])
    case "/best/voice":
    case "/best/video":
    case "/best/decisions": {
      const boardId: Record<string, SpecialistBoardId> = {
        "/best/voice": "speech-to-speech",
        "/best/video": "text-to-video",
        "/best/decisions": "decision-index",
      }
      const board = buildSpecialistBoard(boardId[path])
      const leader = board.entries[0]
      return base(board.kicker, board.title, board.lead, specialistLeadValue(board), leader ? leader.model.name : "No entries", [`${board.entries.length} current models`, "Independent results", `Revised ${rev}`])
    }
    case "/changelog":
      return base("Changelog", "Record history", "Dated additions, corrections and re-sourcing across every model record.", String(changelogCount()), "Dated entries", [`${models} models`, `Revised ${rev}`])
    case "/cli":
      return base("Command line", "The ModelRegistry CLI", "Query the registry from a terminal. No keys, no signup.", String(models), "Models available", ["Zero dependencies", "Free JSON API"])
    case "/companies":
      return base("Labs", "AI labs tracked", "Every laboratory in the registry with its flagship and newest release.", String(labs), "Labs tracked", [`${flagships} flagships`, `${models} models`])
    case "/compare":
      return base("Compare", "Compare AI models", "Side-by-side specifications and independent results, with the source of every figure.", String(models), "Models to compare", ["Same-test results only", `Revised ${rev}`])
    case "/contact":
      return base("Contact", "Contact the maintainer", "Report an error or ask about the registry.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/context":
      return base("Context windows", "Context windows compared", "Published context window for every tracked model.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/docs":
      return base("Api reference", "ModelRegistry API", "A free, read-only JSON API with provenance on every record.", String(models), "Records served", ["OpenAPI 3.1", "CORS open"])
    case "/editorial-policy":
      return base("Editorial policy", "How the registry decides", "What gets published, what gets corrected and who decides.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/flagships":
      return base("Flagships", "Current flagship models", "The primary flagship of every tracked lab, with sources.", String(flagships), "Flagships", [`${labs} labs`, `Revised ${rev}`])
    case "/insights":
      return base("Insights", "Registry insights", "Analyses built from the registry's sourced data.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/insights/cost-of-intelligence":
      return base("Insights", "The cost of intelligence", "What each independent score costs across current models.", String(independentRecords.length), "Models with scores", ["Independent results", `Revised ${rev}`])
    case "/insights/lab-claims-vs-independent":
      return base("Insights", "Lab claims vs independent results", "Where lab-reported figures and independent measurements differ.", String(independentRecords.length), "Models compared", ["Independent results", `Revised ${rev}`])
    case "/licenses":
      return base("Licenses", "Model licenses", "Which models publish weights, and under which license.", String(open), "Open-weight models", [`${models} models`, `Revised ${rev}`])
    case "/methodology":
      return base("Methodology", "How the registry works", "Inclusion standard, sourcing rules and what the dates mean.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/modalities":
      return base("Modalities", "Models by modality", "Text, vision, audio, image and video models, grouped.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/open-source":
      return base("Open source", "Built in the open", "Live repository activity, source code and MIT license details.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/pricing":
      return base("Pricing", "AI model pricing", "Published price per 1M tokens for every tracked model.", String(models), "Models priced", [`${labs} labs`, `Revised ${rev}`])
    case "/privacy":
      return base("Privacy", "Privacy policy", "What the site collects and what it does not.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/terms":
      return base("Terms", "Terms of use", "The rules for using the site, its API and its data.", String(models), "Models tracked", ["MIT licensed", `Revised ${rev}`])
    case "/retired":
      return base("Retired", "Retired models", "Models kept for history after a lab withdrew them.", String(retired), "Retired records", [`${models} models`, `Revised ${rev}`])
    case "/score":
      return base("ModelRegistry Score", "The ModelRegistry Score", "A fixed-reference score across the independent tests.", String(buildIndependentStanding(modelsData).rated), "Models rated", ["Fixed calibration", `Revised ${rev}`])
    case "/irt":
      return base("IRT board", "IRT ability board", "A regularized 2-parameter IRT estimate, published beside the Score and never merged with it.", String(IRT_SCORES.length), "Models scored", ["90% intervals", `Revised ${rev}`])
    case "/suggest":
      return base("Suggest a model", "Suggest a model", "Propose a model for the registry. Every suggestion is reviewed.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/timeline":
      return base("Timeline", "Release timeline", "Every tracked release in order, newest first.", String(models), "Releases", [newest() ? `Newest: ${newest().name}` : "", `Revised ${rev}`].filter(Boolean))
    case "/trust":
      return base("Trust", "Why you can trust the registry", "Sources, check dates and the limits of what the registry can know.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/why":
      return base("Why", "Why use ModelRegistry", "One MCP call instead of fifteen tabs, for people and AI agents.", String(models), "Models tracked", [`${labs} labs`, `Revised ${rev}`])
    case "/verify":
      return base("Verification", "Verify the snapshot", "A published SHA-256 manifest and a detached Ed25519 signature over every dataset file.", "SHA-256", "Root hash", ["Ed25519 signature", `Revised ${rev}`])
    default:
      return null
  }
}

export type ShareImage = { page: string } | { model: string } | { lab: string } | { task: string } | { a: string; b: string }

/** Every route `pageCard` draws. scripts/test-share.js fails if a case is missing here. */
export const OG_PAGE_KEYS = [
  "/about",
  "/alerts",
  "/analytics",
  "/best",
  "/best/voice",
  "/best/video",
  "/best/decisions",
  "/changelog",
  "/cli",
  "/companies",
  "/compare",
  "/contact",
  "/context",
  "/docs",
  "/editorial-policy",
  "/flagships",
  "/insights",
  "/insights/cost-of-intelligence",
  "/insights/lab-claims-vs-independent",
  "/licenses",
  "/methodology",
  "/modalities",
  "/open-source",
  "/pricing",
  "/privacy",
  "/terms",
  "/retired",
  "/score",
  "/irt",
  "/suggest",
  "/timeline",
  "/trust",
  "/why",
  "/verify",
]

const taskSlugs = () => buildBestAnswers().map((answer) => bestSlug(answer.id))

/** Address of a prerendered card below /og/, as path segments, or null if this one is not prerendered. */
function ogSlug(image: ShareImage): string[] | null {
  if ("model" in image) return modelsData.some((m) => m.id === image.model) ? ["model", `${image.model}.png`] : null
  if ("lab" in image) return Object.hasOwn(companies, image.lab) ? ["lab", `${image.lab}.png`] : null
  if ("task" in image) return taskSlugs().includes(image.task) ? ["task", `${image.task}.png`] : null
  if ("page" in image) return OG_PAGE_KEYS.includes(image.page) ? ["page", ...`${image.page.slice(1)}.png`.split("/")] : null
  const published = publishedComparisons(modelsData).some(({ a, b }) => a.id === image.a && b.id === image.b)
  return published ? ["compare", image.a, `${image.b}.png`] : null
}

export function prerenderedOgSlugs(): string[][] {
  const images: ShareImage[] = [
    ...modelsData.map((m) => ({ model: m.id })),
    ...Object.keys(companies).map((lab) => ({ lab })),
    ...taskSlugs().map((task) => ({ task })),
    ...OG_PAGE_KEYS.map((page) => ({ page })),
    ...publishedComparisons(modelsData).map(({ a, b }) => ({ a: a.id, b: b.id })),
  ]
  return [["site.png"], ...images.flatMap((image) => { const slug = ogSlug(image); return slug ? [slug] : [] })]
}

/** The card query a prerendered address stands for. */
export function ogParamsFromPath(slug: string[]): URLSearchParams | null {
  const parts = [...slug]
  const last = parts.pop()?.replace(/\.png$/, "")
  if (!last) return null
  const [kind, ...rest] = parts
  if (!kind) return last === "site" ? new URLSearchParams() : null
  if (kind === "page") return new URLSearchParams({ page: `/${[...rest, last].join("/")}` })
  if (kind === "compare") return rest.length === 1 ? new URLSearchParams({ a: rest[0], b: last }) : null
  return ["model", "lab", "task"].includes(kind) && rest.length === 0 ? new URLSearchParams({ [kind]: last }) : null
}

/** Where an `/api/og` query has a prerendered twin. A dark or unknown card has none. */
export function prerenderedOgPath(query: URLSearchParams): string | null {
  const rest = new URLSearchParams(query)
  if (rest.get("theme") === "light") rest.delete("theme")
  const entries = [...rest]
  if (entries.length === 0) return "/og/site.png"
  const keys = entries.map(([key]) => key).sort().join(",")
  if (!["model", "lab", "task", "page", "a,b"].includes(keys)) return null
  const slug = ogSlug(Object.fromEntries(entries) as ShareImage)
  return slug ? `/og/${slug.join("/")}` : null
}

export function ogImageUrl(image: ShareImage): string {
  const slug = ogSlug(image)
  if (slug) return `${SITE_URL}/og/${slug.join("/")}`
  const q = new URLSearchParams(image as Record<string, string>)
  return `${SITE_URL}/api/og?${q.toString()}`
}

/**
 * Fields an og:type article page must carry: who published it and when. These
 * are living reference pages, so the date is the dataset revision - the same
 * date their sitemap entry carries - and the author is the site itself, never an
 * invented person. Pages that build their own Open Graph block use this too, so
 * the rule cannot drift between the two paths.
 */
export function articleShareFields(): { publishedTime: string; authors: string[] } {
  return { publishedTime: `${datasetRevision.revisedAt}T00:00:00Z`, authors: [SITE_NAME] }
}

/**
 * Fill in the share preview of a page's metadata. Anything the page already
 * set (its own social title or description) is kept; the image and every
 * missing piece is added so Open Graph and Twitter always agree.
 */
export function withShare(meta: Metadata, image: ShareImage, path?: string): Metadata {
  const plain = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined)
  const baseTitle = plain(meta.title) ?? SITE_NAME
  const baseDescription = plain(meta.description) ?? ""
  const og = meta.openGraph ?? {}
  const tw = meta.twitter ?? {}
  const title = plain(og.title) ?? baseTitle
  const description = plain(og.description) ?? baseDescription
  const canonical = plain(meta.alternates?.canonical)
  const url = og.url ? String(og.url) : canonical ?? (path ? `${SITE_URL}${path}` : undefined)
  const src = ogImageUrl(image)
  const type = (og as { type?: string }).type ?? "website"
  const article = type === "article" ? articleShareFields() : {}
  return {
    ...meta,
    ...(type === "article" && !meta.authors ? { authors: [{ name: SITE_NAME }] } : {}),
    openGraph: {
      siteName: SITE_NAME,
      type: "website",
      ...article,
      ...og,
      title,
      description,
      ...(url ? { url } : {}),
      images: [{ url: src, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      ...tw,
      title: plain(tw.title) ?? title,
      description: plain(tw.description) ?? description,
      images: [src],
    },
  }
}
