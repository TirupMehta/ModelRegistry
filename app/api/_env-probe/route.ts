import { readEnv } from "@/lib/env"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * TEMPORARY DIAGNOSTIC. Reports which environment sources exist inside the
 * Worker without exposing any value. Removed once the waitlist is confirmed.
 */
export async function GET() {
  const symbol = Symbol.for("__cloudflare-context__")
  const context = (globalThis as { [key: symbol]: unknown })[symbol] as
    | { env?: Record<string, unknown> }
    | undefined
  return Response.json({
    processEnvKeys: Object.keys(process.env).length,
    processHasDatabaseUrl: Boolean(process.env.DATABASE_URL),
    symbolPresent: context !== undefined,
    contextEnvKeys: context?.env ? Object.keys(context.env).length : null,
    contextEnvNames: context?.env ? Object.keys(context.env).slice(0, 20) : null,
    contextHasDatabaseUrl: Boolean(context?.env?.DATABASE_URL),
    readEnvDatabaseUrl: readEnv("DATABASE_URL") !== undefined,
  })
}
