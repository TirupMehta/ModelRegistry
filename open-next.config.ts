import { defineCloudflareConfig } from "@opennextjs/cloudflare"
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache"

// The registry is overwhelmingly static (prerendered pages and feeds);
// dynamic routes render per request in the Worker. Static-assets
// incremental caching serves the prerendered payloads from Workers
// Static Assets with no extra bindings to provision. If ISR-style
// revalidation ever needs a writable cache, swap this for the R2
// incremental cache and add the NEXT_INC_CACHE_R2_BUCKET binding.
//
// Cache interception stays OFF on purpose. It caches a response under the
// request URL, and Cloudflare's cache key ignores `Vary`, so a page that
// answers both HTML and Markdown by `Accept` could hand a cached HTML body to
// an agent that asked for Markdown. Correct content beats a cheaper hit.
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
})
