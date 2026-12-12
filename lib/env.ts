/**
 * Environment access that works on every deployment target.
 *
 * `process.env` is the normal source: Next loads `.env*` files into it, and
 * OpenNext copies the Worker's bindings into it before the first request.
 * That copy has proven unreliable across adapter and compatibility-flag
 * versions (a Worker with `DATABASE_URL` bound still reported it unset), so
 * this reads the Cloudflare request context as a fallback - the same object
 * `getCloudflareContext()` returns, keyed by the symbol the adapter
 * installs on `globalThis`. Outside Workers the symbol is absent and the
 * helper degrades to plain `process.env`.
 */

const CLOUDFLARE_CONTEXT = Symbol.for("__cloudflare-context__")

type CloudflareContext = { env?: Record<string, unknown> }

function fromCloudflare(name: string): string | undefined {
  const context = (globalThis as { [key: symbol]: unknown })[CLOUDFLARE_CONTEXT] as
    | CloudflareContext
    | undefined
  const value = context?.env?.[name]
  return typeof value === "string" && value.length > 0 ? value : undefined
}

/** The value of `name`, or undefined when it is unset or empty. */
export function readEnv(name: string): string | undefined {
  const value = process.env[name]
  if (typeof value === "string" && value.length > 0) return value
  return fromCloudflare(name)
}

/** First configured name from `names`, in order. */
export function readFirstEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = readEnv(name)
    if (value !== undefined) return value
  }
  return undefined
}
