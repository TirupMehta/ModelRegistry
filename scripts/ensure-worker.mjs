// Wrangler runs this before it bundles (`build.command` in wrangler.jsonc).
// Deploys build the Worker first, so it does nothing for them. Cloudflare's
// branch previews run `wrangler preview` after a plain `next build`, so the
// bundle and its prerendered pages have to be made here.
import { execSync } from "node:child_process"
import { existsSync } from "node:fs"

if (!existsSync(".open-next/worker.js")) {
  execSync("npx opennextjs-cloudflare build", { stdio: "inherit" })
  execSync("npx opennextjs-cloudflare populateCache local", { stdio: "inherit" })
}
