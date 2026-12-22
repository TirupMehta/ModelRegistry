// Pushes every sitemap URL to IndexNow (Bing, Yandex, Seznam, Naver).
// Run after a deploy:  node scripts/indexnow.mjs
//
// A deploy is not always reachable the moment this runs (DNS propagation, a
// platform outage, a paused project). That is an infrastructure fact, not a
// bug in this script, so it is reported as an annotation with the diagnosis
// instead of a stack trace: GitHub surfaces the warning without turning the
// pipeline red for a reason the code cannot fix.

import { lookup } from "node:dns/promises"

const HOST = "modelregistry.tirup.in"
const KEY = "3bb278d13d9d241a2032bd3bac01e662"
const SITE = `https://${HOST}`
const ATTEMPTS = 5

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function annotate(level, message) {
  // GitHub renders ::warning:: / ::error:: as a run annotation; plain node
  // runs just see the text.
  console.log(`::${level}::${message}`)
  console.log(message)
}

/** Why the host is unreachable, in words an operator can act on. */
async function diagnose() {
  try {
    const addresses = await lookup(HOST, { all: true })
    return `DNS resolves (${addresses.map((a) => a.address).join(", ")}) but the request failed.`
  } catch (error) {
    if (error.code === "ENOTFOUND" || error.code === "EAI_AGAIN") {
      return `DNS has no record for ${HOST} (${error.code}). The hostname is not served by anything right now: add the DNS record for this Worker/Vercel project and re-run.`
    }
    return `DNS lookup failed: ${error.code ?? error.message}.`
  }
}

async function fetchSitemap() {
  let lastError = null
  let lastStatus = null
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`${SITE}/sitemap.xml`, {
        redirect: "follow",
        signal: AbortSignal.timeout(20000),
      })
      if (response.ok) return { xml: await response.text(), status: response.status }
      lastStatus = response.status
      const body = (await response.text()).trim().split("\n")[0].slice(0, 120)
      lastError = `HTTP ${response.status} ${body}`
      // A real answer (even a bad one) means DNS and TLS work; only retry
      // transient gateway/limit responses.
      if (![429, 500, 502, 503, 504].includes(response.status)) break
    } catch (error) {
      lastError = error.cause?.code ?? error.message
    }
    if (attempt < ATTEMPTS) await sleep(2000 * attempt)
  }
  return { xml: null, status: lastStatus, error: lastError }
}

const { xml, status, error } = await fetchSitemap()

if (xml === null) {
  const diagnosis = error === "ENOTFOUND" ? await diagnose() : `${error} (HTTP ${status ?? "no response"})`
  annotate(
    "warning",
    `IndexNow skipped: ${SITE}/sitemap.xml is unreachable after ${ATTEMPTS} attempts. ${diagnosis}`
  )
  process.exit(0)
}

const decodeXml = (value) =>
  value
    .trim()
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    // Last, so "&amp;lt;" decodes to the text "&lt;" and not to "<".
    .replace(/&amp;/g, "&")

const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decodeXml(m[1])).filter(Boolean)

if (urlList.length === 0) {
  annotate("error", `IndexNow failed: ${SITE}/sitemap.xml returned no URLs.`)
  process.exit(1)
}

let res
try {
  res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList }),
    signal: AbortSignal.timeout(20000),
  })
  console.log(`IndexNow: submitted ${urlList.length} URLs -> HTTP ${res.status}`)
} catch (err) {
  annotate("warning", `IndexNow submission failed: ${err?.message ?? "network error"}`)
  process.exit(0)
}

// IndexNow answers 200 (accepted) or 202 (accepted, key check pending).
// 422 means the key file did not validate, 429 is a throttle to retry later.
if (![200, 202].includes(res.status)) {
  annotate("error", `IndexNow rejected the submission: HTTP ${res.status}. ${(await res.text()).slice(0, 200)}`)
  process.exit(1)
}
