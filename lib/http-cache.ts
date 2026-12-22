import { createHash } from "crypto"
import { datasetRevision } from "@/data/revision"

/**
 * The caching contract for generated documents: the full snapshot, the JSON
 * API, llms.txt, llms-full.txt and the feeds.
 *
 * They are large (the snapshot is ~577 KB) and clients poll them, so a response
 * without a validator makes every poll a full download. The ETag is a hash of
 * the body being served, so anything that changes the bytes (data, code, a
 * price window closing) changes the tag, with no cache key to keep in step.
 */

const DEFAULT_S_MAX_AGE = 3600
const DEFAULT_STALE_WHILE_REVALIDATE = 86_400

export interface TaggedDocument {
  body: string
  etag: string
}

export function tagDocument(body: string): TaggedDocument {
  return { body, etag: `"${createHash("sha256").update(body).digest("hex").slice(0, 32)}"` }
}

/** Builds and hashes a document that never changes within a deploy, once per isolate, on first use. */
export function buildOnce(build: () => string): () => TaggedDocument {
  let document: TaggedDocument | undefined
  return () => (document ??= tagDocument(build()))
}

/** The dataset's revision date. Never the request time. */
export function datasetLastModified(): string {
  return new Date(`${datasetRevision.revisedAt}T00:00:00Z`).toUTCString()
}

interface ConditionalOptions {
  contentType: string
  /** Headers that belong to this document only (e.g. Content-Disposition). */
  headers?: Record<string, string>
  sMaxAge?: number
  staleWhileRevalidate?: number
}

/**
 * Weak ETag comparison per RFC 9110 §13.1.2 (matches `W/"..."`, comma-separated
 * lists, and `*`). Shared across generated documents and `/api/v1/*` handlers so
 * CDN-weakened validators still yield 304 instead of re-sending full bodies.
 */
export function ifNoneMatchMatches(header: string | null, etag: string): boolean {
  if (!header) return false
  const normalize = (tag: string) => tag.replace(/^W\//i, "").trim()
  const target = normalize(etag)
  return header
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean)
    .some((token) => token === "*" || normalize(token) === target)
}

/**
 * Answers with the body, or with a bodyless 304 when the client already holds
 * this exact document. `If-None-Match` is matched per token, so a client that sends
 * several tags (a list cache) or a CDN-weakened `W/` tag still revalidates.
 */
export function conditionalDocument(
  request: Request,
  document: string | TaggedDocument,
  options: ConditionalOptions,
): Response {
  const { body, etag } = typeof document === "string" ? tagDocument(document) : document
  const headers = new Headers({
    "Content-Type": options.contentType,
    ETag: etag,
    "Last-Modified": datasetLastModified(),
    "Cache-Control": `public, s-maxage=${options.sMaxAge ?? DEFAULT_S_MAX_AGE}, stale-while-revalidate=${
      options.staleWhileRevalidate ?? DEFAULT_STALE_WHILE_REVALIDATE
    }`,
    ...options.headers,
  })

  const matches = ifNoneMatchMatches(request.headers.get("if-none-match"), etag)

  return new Response(matches ? null : body, { status: matches ? 304 : 200, headers })
}
