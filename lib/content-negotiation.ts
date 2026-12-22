/**
 * HTTP content negotiation helpers (RFC 9110 §12.5.1).
 *
 * Kept in lib/ so the middleware, the API documentation tests, and any future
 * server component share one implementation of "does this client want
 * Markdown?".
 */

function parseQuality(value: string): number {
  if (!/^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(value)) return 0
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0
}

function getAcceptQuality(acceptHeader: string | null | undefined, targets: readonly string[]): number {
  if (!acceptHeader) return -1
  let best = -1

  for (const part of acceptHeader.split(",")) {
    const [typePart, ...params] = part.trim().split(";")
    const type = typePart.trim().toLowerCase()
    if (!targets.includes(type)) continue

    let quality = 1
    for (const param of params) {
      const [key, raw] = param.split("=")
      if (key?.trim().toLowerCase() === "q" && raw !== undefined) {
        quality = parseQuality(raw.trim())
      }
    }

    best = Math.max(best, quality)
  }

  return best
}

/** True when the client explicitly accepts HTML or XHTML with positive quality. */
export function acceptsHtml(acceptHeader: string | null | undefined): boolean {
  return getAcceptQuality(acceptHeader, ["text/html", "application/xhtml+xml"]) > 0
}

/**
 * True when the client prefers Markdown over HTML.
 *
 * Compares the quality values of `text/markdown` and `text/html` (or XHTML)
 * rather than looking for a substring: `Accept: text/markdown, text/html;q=0.9`
 * prefers Markdown, while a browser's `text/html,application/xhtml+xml,...`
 * carries no Markdown token and never triggers the rewrite.
 */
export function prefersMarkdown(acceptHeader: string | null | undefined): boolean {
  if (!acceptHeader) return false
  const markdownQuality = getAcceptQuality(acceptHeader, ["text/markdown"])
  const htmlQuality = getAcceptQuality(acceptHeader, ["text/html", "application/xhtml+xml"])
  return markdownQuality > 0 && markdownQuality >= htmlQuality
}
