import { notFound, permanentRedirect, redirect } from "next/navigation"
import { Metadata } from "next"
import Link from "next/link"
import { modelsData } from "@/data/models"
import { companies } from "@/data/companies"
import { providerApiIds } from "@/data/api-ids"
import { resolveAlias } from "@/lib/canonical"
import { activePromo } from "@/lib/promo"
import { resolveCompanyFallback } from "@/lib/model-fallback"
import { independentFor } from "@/lib/independent"
import { specialistBoardForModel } from "@/lib/specialist"
import { modelSiblings, modelFolio } from "@/lib/registry"
import { articleShareFields } from "@/lib/share"
import { ORGANIZATION_ID, PERSON_ID, WEBSITE_ID } from "@/lib/entities"
import { isoDateTime, measuredProperties } from "@/lib/seo"
import { buildAlternatives } from "@/lib/alternatives"
import { toListItem } from "@/lib/model-list"
import { safeJsonLd } from "@/lib/utils"
import Header from "@/components/header"
import AnalyticsEvent from "@/components/analytics-event"
import ModelPageView from "@/components/model-page-view"
import ModelOpenWeights from "@/components/model-open-weights"
import ModelApiIds from "@/components/model-api-ids"
import { ModelComparisons, ModelFaq, ModelPositions, ModelProvenance } from "@/components/model-dossier"

interface Props {
  params: Promise<{ id: string }>
}

// Every record is in-repo and baked at build time. A data change ships with a
// deploy, so there is nothing to revalidate on a timer: no ISR writes, no
// background re-render, and no stale-window read. Rebuild to publish a change.
export const revalidate = false

export async function generateStaticParams() {
  return modelsData.map((m) => ({ id: m.id }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const canonicalId = resolveAlias(id)
  const lookupId = canonicalId ?? id
  const model = modelsData.find((m) => m.id === lookupId) ?? resolveCompanyFallback(lookupId, modelsData)

  if (!model) {
    return {
      title: "Model Not Found",
      description: "The requested model specification could not be located in the registry.",
      robots: { index: false, follow: true },
    }
  }

  const title = `${model.name} (${model.companyName}) - Specs, Context & Benchmarks`
  const description = `${model.highlight} Context: ${model.contextWindow}. Architecture: ${model.parameters}. Release: ${model.releaseDate}.`

  return {
    title,
    description,
    alternates: {
      canonical: `https://modelregistry.tirup.in/models/${model.id}`,
    },
    openGraph: {
      title: `${model.name} (${model.companyName}) Datasheet`,
      description,
      url: `https://modelregistry.tirup.in/models/${model.id}`,
      siteName: "ModelRegistry",
      type: "article",
      ...articleShareFields(),
      images: [
        {
          url: `https://modelregistry.tirup.in/api/og?model=${model.id}`,
          width: 1200,
          height: 630,
          alt: `${model.name} Datasheet`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${model.name} - Technical Specs & Benchmarks`,
      description,
      images: [`https://modelregistry.tirup.in/api/og?model=${model.id}`],
    },
  }
}

export default async function ModelPage({ params }: Props) {
  const { id } = await params
  const model = modelsData.find((m) => m.id === id)

  if (!model) {
    // A recorded rename wins over the fuzzy fallback: an alias is a fact, the
    // fallback is a guess. Permanent redirect (308), which is the modern
    // method-preserving form of a 301 and what search engines treat as permanent.
    const canonical = resolveAlias(id)
    if (canonical) permanentRedirect(`/models/${canonical}`)

    const fallback = resolveCompanyFallback(id, modelsData)
    if (!fallback) {
      notFound()
    }
    redirect(`/models/${fallback.id}`)
  }

  // JSON-LD: this page is a registry datasheet about the model (a
  // TechArticle), not the model software itself - so no Software-Application
  // type is emitted. Citations point at the primary sources behind the record.
  // The publisher/maintainer refs connect the datasheet to the site and to the
  // person who keeps it, so "who says this" resolves to a real entity instead
  // of an anonymous page.
  const company = companies[model.companyId]
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    "@id": `https://modelregistry.tirup.in/models/${model.id}#datasheet`,
    headline: `${model.name} - specs, context and benchmarks`,
    description: model.highlight,
    image: `https://modelregistry.tirup.in/api/og?model=${model.id}`,
    datePublished: isoDateTime(model.releaseDate),
    dateModified: isoDateTime(model.lastVerifiedAt),
    author: { "@id": ORGANIZATION_ID },
    publisher: { "@id": ORGANIZATION_ID },
    maintainer: { "@id": PERSON_ID },
    isPartOf: { "@id": WEBSITE_ID },
    mainEntityOfPage: `https://modelregistry.tirup.in/models/${model.id}`,
    about: {
      "@type": "Organization",
      name: model.companyName,
      ...(company?.website ? { url: company.website } : {}),
    },
    citation: model.sources.map((s) => s.url),
    keywords: [
      model.name,
      `${model.name} specs`,
      `${model.name} context window`,
      `${model.name} pricing`,
      model.companyName,
      model.categoryLabel,
      "AI model specifications",
      "model datasheet",
    ],
    inLanguage: "en",
    isAccessibleForFree: true,
    url: `https://modelregistry.tirup.in/models/${model.id}`,
    // Numeric facts as machine data rather than prose, so an answer engine can
    // read the context window and the price without parsing a sentence.
    variableMeasured: measuredProperties(model),
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: ["h1", "#model-faq"],
    },
  }

  // Mirrors the visible LEDGER / {LAB} / {id} breadcrumb trail.
  const jsonLdBreadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Ledger", item: "https://modelregistry.tirup.in/" },
      {
        "@type": "ListItem",
        position: 2,
        name: model.companyName,
        item: `https://modelregistry.tirup.in/companies/${model.companyId}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: model.name,
        item: `https://modelregistry.tirup.in/models/${model.id}`,
      },
    ],
  }

  // Sibling links and export folio are derived server-side so the client
  // view never bundles the dataset for them. The promo window is resolved
  // here too: it depends on today's date and must be stable across hydration.
  const siblings = modelSiblings(model, 3, modelsData)
  const { folio, folioId } = modelFolio(model.id, modelsData)
  const promoEndsAt = activePromo(model, new Date().toISOString().slice(0, 10))?.endsAt ?? null
  const independentTerminalBench = independentFor(model.id)?.values.terminalBench41
  const verifiedApiIds = providerApiIds.filter((entry) => entry.modelId === model.id).map((entry) => entry.id)
  const specialistBoard = specialistBoardForModel(model.id)

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLdBreadcrumb) }}
      />
      <Header />
      <AnalyticsEvent
        event="model_viewed"
        properties={{
          model: model.id,
          company: model.companyId,
          category: model.categoryLabel,
          flagship: model.isCompanyFlagship,
        }}
      />
      <ModelPageView
        model={toListItem(model)}
        siblings={siblings.map((s) => ({ id: s.id, name: s.name, categoryLabel: s.categoryLabel, releaseDate: s.releaseDate }))}
        folio={folio}
        folioId={folioId}
        promoEndsAt={promoEndsAt}
        independentTerminalBench={independentTerminalBench}
        verifiedApiIds={verifiedApiIds}
        footer={<ModelProvenance model={model} />}
      >
        <ModelOpenWeights model={model} />
        {specialistBoard && (
          <p className="mb-8 text-body">
            <Link href={specialistBoard.path} className="text-accent-ink underline-offset-4 hover:underline">
              {model.name} on the independent {specialistBoard.label} board
            </Link>
          </p>
        )}
        <ModelApiIds model={model} />
        <ModelPositions model={model} />
        <ModelFaq model={model} />
        <ModelComparisons model={model} />
        {(buildAlternatives(model)?.total ?? 0) >= 3 && (
          <p className="mb-8 text-body">
            <Link href={`/alternatives/${model.id}`} className="text-accent-ink underline-offset-4 hover:underline">
              Alternatives to {model.name}: cheaper, stronger and open-weight options
            </Link>
          </p>
        )}
      </ModelPageView>
    </>
  )
}
