import { renderOgCard } from "@/lib/og-render"
import { ogParamsFromPath, prerenderedOgSlugs } from "@/lib/share"

// Every share card is drawn once, during the build, and then served as a file.
export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return prerenderedOgSlugs().map((slug) => ({ slug }))
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const query = ogParamsFromPath((await params).slug)
  return query ? renderOgCard(query) : new Response("Not found", { status: 404 })
}
