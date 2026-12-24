import { NextRequest } from "next/server"
import { renderOgCard } from "@/lib/og-render"
import { prerenderedOgPath } from "@/lib/share"

/**
 * Old and free-form card addresses. Drawing a card costs more CPU than a Worker
 * reliably gets (Cloudflare error 1102), so every card that exists at build time
 * is prerendered under /og/ and this only points there.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const path = prerenderedOgPath(url.searchParams)
  if (path) {
    return new Response(null, {
      status: 302,
      headers: { Location: new URL(path, url.origin).toString(), "Cache-Control": "public, max-age=86400" },
    })
  }
  return renderOgCard(url.searchParams, url.origin)
}
