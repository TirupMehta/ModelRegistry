"use client"

import Script from "next/script"
import { useRef } from "react"
import { POSTHOG_KEY, POSTHOG_SCRIPT_SRC, analyticsConfig, flushAnalytics } from "@/lib/analytics"

/**
 * Loads PostHog's maintained browser bundle after the page is interactive.
 *
 * The script is served from our own origin through a CDN-cached route
 * (app/ingest/static), so blockers that target *.posthog.com do not drop it and
 * the 411 KB bundle is not origin transfer on every visit. The SDK still never
 * enters the Next.js bundle. Rendering nothing without a project key means an
 * unconfigured checkout sends no analytics at all.
 */
export default function PostHogAnalytics() {
  const initialized = useRef(false)

  if (!POSTHOG_KEY) return null

  const start = () => {
    if (initialized.current) return
    const client = window.posthog
    if (typeof client?.init !== "function") return
    initialized.current = true
    client.init(POSTHOG_KEY, analyticsConfig())
    flushAnalytics()
  }

  return (
    <Script
      id="posthog-array"
      src={POSTHOG_SCRIPT_SRC}
      strategy="lazyOnload"
      onLoad={start}
      onReady={start}
    />
  )
}
