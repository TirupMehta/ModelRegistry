import { PostHog } from "posthog-node"
import { randomUUID } from "node:crypto"
import { readEnv } from "@/lib/env"

/**
 * Server-side events for things a browser cannot report reliably: a completed
 * waitlist signup, for example, must count even if the visitor closes the tab
 * before the response is read.
 *
 * Project API keys are public by design, so the same NEXT_PUBLIC_POSTHOG_KEY
 * used by the browser is enough here. With no key configured this is a no-op.
 *
 * `flushAt: 1` sends immediately and `flush()` waits for the request, because
 * a serverless function can be frozen the moment its response is written.
 * GeoIP is disabled so the event carries no location derived from the caller.
 */

let client: PostHog | undefined
let clientSignature: string | undefined

function getClient(): PostHog | null {
  const key = readEnv("NEXT_PUBLIC_POSTHOG_KEY")
  if (!key) return null
  const host = (readEnv("NEXT_PUBLIC_POSTHOG_HOST") || "https://us.i.posthog.com").replace(/\/+$/, "")
  const signature = `${key}\0${host}`
  if (!client || clientSignature !== signature) {
    client = new PostHog(key, { host, flushAt: 1, flushInterval: 0, disableGeoip: true })
    clientSignature = signature
  }
  return client
}

export async function captureServerEvent(
  event: string,
  properties: Record<string, string | number | boolean | null | undefined> = {},
): Promise<void> {
  const ph = getClient()
  if (!ph) return
  try {
    // A random id keeps the event anonymous and unlinked to any other visit.
    // No email address, IP or form text is ever sent.
    ph.capture({ distinctId: `server_${randomUUID()}`, event, properties })
    await ph.flush()
  } catch (error) {
    // Analytics must never turn a successful action into a failed request.
    console.error("[analytics] server event failed", error instanceof Error ? error.name : "unknown")
  }
}
