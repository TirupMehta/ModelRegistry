import { createHash } from "crypto"
import { datasetRevision } from "@/data/revision"

/**
 * The caching contract for generated documents that only change with the
 * dataset: the full snapshot, llms.txt, llms-full.txt.
 *
 * They are large (the snapshot is ~577 KB) and clients poll them, so a response
 * without a validator makes every poll a full download. Each of these carries
 * the same strong ETag derived from `datasetRevision.contentHash` plus a variant
 * label, and standard cache headers, so a repeat request is a 304 with no body.
 *
 * The tag is derived from the revision rather than a clock: the same dataset
 * always produces the same tag, and a data change always produces a new one.
 */

const DEFAULT_S_MAX_AGE = 3600
const DEFAULT_STALE_WHILE_REVALIDATE = 86_400

export function revisionEtag(variant: string): string {
  return `"${createHash("sha256")
    .update(datasetRevision.contentHash)
    .update(variant)
    .digest("hex")
    .slice(0, 32)}"`
}

/** The dataset's revision date. Never the request time. */
export function datasetLastModified(): string {
  return new Date(`${datasetRevision.revisedAt}T00:00:00Z`).toUTCString()
}

interface ConditionalOptions {
  contentType: string
  variant: string
  /** Headers that belong to this document only (e.g. Content-Disposition). */
  headers?: Record<string, string>
  sMaxAge?: number
  staleWhileRevalidate?: number
}

/**
 * Answers with the body, or with a bodyless 304 when the client already holds
 * this revision. `If-None-Match` is matched per token, so a client that sends
 * several tags (a list cache) still revalidates correctly.
 */
export function conditionalDocument(request: Request, body: string, options: ConditionalOptions): Response {
  const etag = revisionEtag(options.variant)
  const headers = new Headers({
    "Content-Type": options.contentType,
    ETag: etag,
    "Last-Modified": datasetLastModified(),
    "Cache-Control": `public, s-maxage=${options.sMaxAge ?? DEFAULT_S_MAX_AGE}, stale-while-revalidate=${
      options.staleWhileRevalidate ?? DEFAULT_STALE_WHILE_REVALIDATE
    }`,
    ...options.headers,
  })

  const matches = (request.headers.get("if-none-match") ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean)
    .some((token) => token === etag || token === "*")

  return new Response(matches ? null : body, { status: matches ? 304 : 200, headers })
}
