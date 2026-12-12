import { defineCloudflareConfig } from "@opennextjs/cloudflare"
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache"

// The registry is overwhelmingly static (prerendered pages and feeds);
// dynamic routes render per request in the Worker. Static-assets
// incremental caching serves the prerendered payloads from Workers
// Static Assets with no extra bindings to provision. If ISR-style
// revalidation ever needs a writable cache, swap this for the R2
// incremental cache and add the NEXT_INC_CACHE_R2_BUCKET binding.
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
})
