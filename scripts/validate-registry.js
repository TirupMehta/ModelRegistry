const fs = require("fs")
const path = require("path")
const ts = require("typescript")
const vm = require("vm")

console.log("🔍 Validating ModelRegistry dataset integrity...")

function loadTsModule(relPath) {
  const fullPath = path.resolve(__dirname, relPath)
  const source = fs.readFileSync(fullPath, "utf8")
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText

  const mod = { exports: {} }
  const ctx = vm.createContext({
    module: mod,
    exports: mod.exports,
    require,
    console,
  })
  vm.runInContext(transpiled, ctx)
  return mod.exports
}

const { modelsData } = loadTsModule("../data/models.ts")
const { companies } = loadTsModule("../data/companies.ts")
const { leaderboardSpotlights, leaderboardMethodology } = loadTsModule("../data/leaderboard.ts")

// Records labelled current (flagship / latest checkpoint) must have been
// source-checked within this window, or the label is stale.
const VERIFICATION_FRESHNESS_DAYS = 90
const VERIFICATION_STATUSES = new Set(["verified", "partially_verified", "unverified", "retired"])
const SOURCE_TYPES = new Set([
  "announcement",
  "api-docs",
  "pricing",
  "model-card",
  "paper",
  "weights",
  "benchmark",
  "console",
])
const CORE_SOURCED_FIELDS = [
  "releaseDate",
  "contextWindow",
  "maxOutputTokens",
  "parameters",
  "license",
  "pricing",
  "modalities",
  "isCompanyFlagship",
  "isLatestCheckpoint",
]

function isValidDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const ms = Date.parse(`${s}T00:00:00Z`)
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === s
}

function isHttpUrl(u) {
  try {
    const parsed = new URL(u)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

function daysSince(dateStr) {
  return (Date.now() - new Date(`${dateStr}T00:00:00Z`).getTime()) / (1000 * 60 * 60 * 24)
}

const errors = []
const seenIds = new Set()
const validCompanyIds = new Set(Object.keys(companies))
const companyFlagshipCounts = {}
const companyCheckpointCounts = {}
const companyModelNames = {}

modelsData.forEach((model, index) => {
  const prefix = `Model #${index + 1} [${model.id || "MISSING_ID"}]`

  // 1. ID validations
  if (!model.id || typeof model.id !== "string") {
    errors.push(`${prefix}: Missing or invalid 'id'. Must be a string.`)
  } else {
    if (seenIds.has(model.id)) {
      errors.push(`${prefix}: Duplicate id '${model.id}' detected. IDs must be unique.`)
    }
    if (!/^[a-z0-9-]+$/.test(model.id)) {
      errors.push(`${prefix}: ID '${model.id}' must be lowercase alphanumeric with hyphens only.`)
    }
    seenIds.add(model.id)
  }

  // 2. Name validation
  if (!model.name || model.name.trim().length === 0) {
    errors.push(`${prefix}: 'name' cannot be empty.`)
  }

  // 3. Company validation
  if (!model.companyId || !validCompanyIds.has(model.companyId)) {
    errors.push(
      `${prefix}: Unknown companyId '${model.companyId}'. Valid: ${Array.from(validCompanyIds).join(", ")}`
    )
  } else {
    if (model.isCompanyFlagship) {
      companyFlagshipCounts[model.companyId] = (companyFlagshipCounts[model.companyId] || 0) + 1
    }
    if (model.isLatestCheckpoint) {
      companyCheckpointCounts[model.companyId] = (companyCheckpointCounts[model.companyId] || 0) + 1
    }
    if (model.name) {
      companyModelNames[model.companyId] = companyModelNames[model.companyId] || new Set()
      companyModelNames[model.companyId].add(model.name)
    }
  }

  // 4. Date validation
  if (!isValidDate(model.releaseDate)) {
    errors.push(`${prefix}: 'releaseDate' must be a valid YYYY-MM-DD date (got: ${model.releaseDate}).`)
  }

  // 5. Specs validation
  if (!model.contextWindow) {
    errors.push(`${prefix}: 'contextWindow' is required (e.g. '1,000,000 tokens').`)
  }
  if (!model.parameters) {
    errors.push(`${prefix}: 'parameters' is required (e.g. '1.6T MoE').`)
  }
  if (!model.pricing || typeof model.pricing.input !== "number" || typeof model.pricing.output !== "number") {
    errors.push(`${prefix}: 'pricing' must contain numeric 'input' and 'output' values.`)
  }
  if (!model.highlight || model.highlight.trim().length < 10) {
    errors.push(`${prefix}: 'highlight' must be a descriptive summary (min 10 chars).`)
  }

  // 5b. Category / pricing-unit / modality enums (must match the ModelItem union)
  const validCategories = new Set(["flagship", "reasoning", "open-weights", "code", "multimodal", "audio", "image", "video"])
  if (!validCategories.has(model.category)) {
    errors.push(`${prefix}: Unknown category '${model.category}'. Valid: ${Array.from(validCategories).join(", ")}`)
  }
  const validModalities = new Set(["Text", "Vision", "Audio", "Video", "Code", "Image"])
  ;(model.modalities || []).forEach((mod) => {
    if (!validModalities.has(mod)) {
      errors.push(`${prefix}: Unknown modality '${mod}'. Valid: ${Array.from(validModalities).join(", ")}`)
    }
  })
  if (model.pricingUnit !== undefined && model.pricingUnit !== "per second" && model.pricingUnit !== "per 1M characters") {
    errors.push(`${prefix}: Unknown pricingUnit '${model.pricingUnit}'. Only 'per second' and 'per 1M characters' are allowed (token pricing is the default).`)
  }
  if (model.pricingCurrency !== undefined && model.pricingCurrency !== "INR" && model.pricingCurrency !== "CNY") {
    errors.push(`${prefix}: Unknown pricingCurrency '${model.pricingCurrency}'. Only 'INR' and 'CNY' are allowed (USD is the default).`)
  }

  // 5c. Sub-variants (rendered inside the parent page, not separate entries)
  if (model.variants !== undefined) {
    if (!Array.isArray(model.variants)) {
      errors.push(`${prefix}: 'variants' must be an array.`)
    } else {
      model.variants.forEach((v, vIdx) => {
        if (!v.name || !v.role || !v.detail || !v.pricingNote) {
          errors.push(`${prefix}: variants[${vIdx}] needs name, role, detail, and pricingNote.`)
        }
        if (v.link && !isHttpUrl(v.link)) {
          errors.push(`${prefix}: Invalid HTTP(S) URL '${v.link}' in variants[${vIdx}].link.`)
        }
      })
    }
  }

  // 6. Links validation
  if (model.links) {
    // Validate every outbound link the record can render or expose, not just
    // the three that used to be spot-checked - a malformed apiDocs/paper URL
    // would leak into the API payload, feeds, and llms-full.txt unchecked.
    const urls = [
      model.links.announcement,
      model.links.playground,
      model.links.apiDocs,
      model.links.paper,
      model.links.weights,
    ].filter(Boolean)
    urls.forEach((u) => {
      if (!isHttpUrl(u)) {
        errors.push(`${prefix}: Invalid HTTP(S) URL '${u}' in links.`)
      }
    })
  }
})

// Verify provenance: every published record must explain where its claims
// come from, and current/latest/flagship labels require live evidence.
modelsData.forEach((model, index) => {
  const prefix = `Model #${index + 1} [${model.id || "MISSING_ID"}]`
  const isCurrent = Boolean(model.isCompanyFlagship || model.isLatestCheckpoint)

  // The registry publishes confirmed records only: every record is verified or retired.
  if (model.verificationStatus === "partially_verified" || model.verificationStatus === "unverified") {
    errors.push(
      `${prefix}: verificationStatus is '${model.verificationStatus}'. Re-source the record against primary pages and mark it verified (or retired) before it ships; see AGENTS.md.`
    )
  }
  if (!VERIFICATION_STATUSES.has(model.verificationStatus)) {
    errors.push(
      `${prefix}: Unknown verificationStatus '${model.verificationStatus}'. Valid: ${Array.from(VERIFICATION_STATUSES).join(", ")}.`
    )
  }
  if (!isValidDate(model.lastVerifiedAt)) {
    errors.push(`${prefix}: 'lastVerifiedAt' must be YYYY-MM-DD (got: ${model.lastVerifiedAt}).`)
  }
  if (!Array.isArray(model.sources) || model.sources.length === 0) {
    errors.push(`${prefix}: Published model has no official source. Add at least one SourceRef.`)
  } else {
    model.sources.forEach((s, sIdx) => {
      if (!s || !isHttpUrl(s.url)) {
        errors.push(`${prefix}: sources[${sIdx}] has a malformed URL ('${s && s.url}').`)
      }
      if (!s || typeof s.publisher !== "string" || s.publisher.trim().length === 0) {
        errors.push(`${prefix}: sources[${sIdx}] needs a publisher.`)
      }
      if (!s || typeof s.title !== "string" || s.title.trim().length === 0) {
        errors.push(`${prefix}: sources[${sIdx}] needs a title.`)
      }
      if (!s || !isValidDate(s.accessedAt)) {
        errors.push(`${prefix}: sources[${sIdx}] needs accessedAt as YYYY-MM-DD.`)
      }
      if (!s || !SOURCE_TYPES.has(s.sourceType)) {
        errors.push(
          `${prefix}: sources[${sIdx}] has unknown sourceType '${s && s.sourceType}'. Valid: ${Array.from(SOURCE_TYPES).join(", ")}.`
        )
      }
    })
  }
  if (!model.changeLog || !Array.isArray(model.changeLog) || model.changeLog.length === 0) {
    errors.push(`${prefix}: 'changeLog' must contain at least the initial entry.`)
  } else {
    model.changeLog.forEach((entry, cIdx) => {
      if (!entry || !isValidDate(entry.date)) {
        errors.push(`${prefix}: changeLog[${cIdx}] needs a valid YYYY-MM-DD date.`)
      }
      if (!entry || typeof entry.summary !== "string" || entry.summary.trim().length === 0) {
        errors.push(`${prefix}: changeLog[${cIdx}] needs a non-empty summary.`)
      }
      if (entry?.sources !== undefined) {
        if (!Array.isArray(entry.sources)) {
          errors.push(`${prefix}: changeLog[${cIdx}].sources must be an array.`)
        } else {
          entry.sources.forEach((u, uIdx) => {
            if (!isHttpUrl(u)) {
              errors.push(`${prefix}: changeLog[${cIdx}].sources[${uIdx}] must be an HTTP(S) URL.`)
            }
          })
        }
      }
    })
  }
  if (model.supersededBy !== undefined) {
    if (!seenIds.has(model.supersededBy)) {
      errors.push(`${prefix}: supersededBy '${model.supersededBy}' does not match any model id.`)
    }
    if (model.supersededBy === model.id) {
      errors.push(`${prefix}: supersededBy must reference a different model.`)
    }
    if (model.isCompanyFlagship || model.isLatestCheckpoint) {
      errors.push(`${prefix}: a superseded record cannot still carry a flagship or latest label.`)
    }
  }
  // Dates must be internally consistent: no source can have been read after the
  // record says it was last checked, and no price can be negative.
  if (isValidDate(model.lastVerifiedAt)) {
    ;(model.sources || []).forEach((s, sIdx) => {
      if (s && isValidDate(s.accessedAt) && s.accessedAt > model.lastVerifiedAt) {
        errors.push(
          `${prefix}: sources[${sIdx}] was read on ${s.accessedAt}, after lastVerifiedAt ${model.lastVerifiedAt}.`
        )
      }
    })
  }
  if (
    model.pricing &&
    (!Number.isFinite(model.pricing.input) || !Number.isFinite(model.pricing.output) || model.pricing.input < 0 || model.pricing.output < 0)
  ) {
    errors.push(`${prefix}: pricing must be finite and non-negative.`)
  }
  if (model.contextWindowTokens !== undefined && (!Number.isFinite(model.contextWindowTokens) || model.contextWindowTokens < 0)) {
    errors.push(`${prefix}: contextWindowTokens must be a finite, non-negative number.`)
  }

  // `verified` means every core fact was read against a live primary source:
  // field-level citations are mandatory, benchmarks included when published.
  if (model.verificationStatus === "verified") {
    const required = [...CORE_SOURCED_FIELDS]
    if (model.benchmarks && Object.keys(model.benchmarks).length > 0) required.push("benchmarks")
    required.forEach((field) => {
      const refs = model.fieldSources && model.fieldSources[field]
      if (!Array.isArray(refs) || refs.length === 0) {
        errors.push(`${prefix}: 'verified' record lacks field-level sourcing for '${field}'.`)
      } else {
        refs.forEach((r) => {
          if (!r || !isHttpUrl(r.url)) {
            errors.push(`${prefix}: 'verified' field '${field}' cites a malformed URL.`)
          }
        })
      }
    })
  }

  // Current / latest / flagship labels require fresh, live evidence.
  if (isCurrent) {
    if (model.verificationStatus !== "verified") {
      errors.push(
        `${prefix}: Labeled flagship/latest but verificationStatus is '${model.verificationStatus}'. Current labels require verified evidence.`
      )
    }
    const liveSources = (model.sources || []).filter((s) => s && s.live === true)
    if (liveSources.length === 0) {
      errors.push(`${prefix}: Labeled flagship/latest but has no live (HTTP 2xx) official source.`)
    }
    if (isValidDate(model.lastVerifiedAt) && daysSince(model.lastVerifiedAt) > VERIFICATION_FRESHNESS_DAYS) {
      errors.push(
        `${prefix}: Labeled flagship/latest but lastVerifiedAt (${model.lastVerifiedAt}) is older than ${VERIFICATION_FRESHNESS_DAYS} days.`
      )
    }
  }
})

// Supersession is a same-laboratory, forward-in-time claim: a successor must be
// a real record from the same lab released strictly later. Checking it here keeps
// a copy-paste id from pointing a record at an older or unrelated model.
const modelsById = new Map(modelsData.map((model) => [model.id, model]))
modelsData.forEach((model) => {
  if (!model.supersededBy) return
  const successor = modelsById.get(model.supersededBy)
  if (!successor) return // already reported above
  const prefix = `Model [${model.id}]`
  if (successor.companyId !== model.companyId) {
    errors.push(`${prefix}: supersededBy '${successor.id}' belongs to another laboratory (${successor.companyId}).`)
  }
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(model.releaseDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(successor.releaseDate) &&
    successor.releaseDate <= model.releaseDate
  ) {
    errors.push(`${prefix}: supersededBy '${successor.id}' was released ${successor.releaseDate}, not after ${model.releaseDate}.`)
  }
})

// Every leaderboard section needs a published methodology with cited sources.
for (const section of Object.keys(leaderboardSpotlights)) {
  const method = leaderboardMethodology && leaderboardMethodology[section]
  if (!method || typeof method.basis !== "string" || method.basis.trim().length < 20) {
    errors.push(`Leaderboard section '${section}' lacks a published methodology basis.`)
  }
  if (!method || !isValidDate(method.evaluatedAt)) {
    errors.push(`Leaderboard section '${section}' lacks a valid evaluatedAt date.`)
  }
  if (!method || !Array.isArray(method.sources) || method.sources.length === 0) {
    errors.push(`Leaderboard section '${section}' lacks cited source data.`)
  } else {
    method.sources.forEach((u) => {
      if (!isHttpUrl(u)) errors.push(`Leaderboard section '${section}' cites a malformed URL ('${u}').`)
    })
  }
}

// Verify that every leaderboard spotlight ID points at a real model,
// so renames/merges can never silently empty a leaderboard section.
for (const [section, ids] of Object.entries(leaderboardSpotlights)) {
  ids.forEach((id) => {
    if (!seenIds.has(id)) {
      errors.push(`Leaderboard section '${section}': unknown model id '${id}'. Update data/leaderboard.ts.`)
    }
  })
}

// Company website URLs must be valid: /companies calls new URL() at render,
// so one malformed URL would crash the whole page.
for (const [companyId, company] of Object.entries(companies)) {
  try {
    new URL(company.website)
  } catch {
    errors.push(`Company '${companyId}': invalid website URL '${company.website}'.`)
  }
}

// Verify that each company has at least one flagship model
for (const companyId of validCompanyIds) {
  const count = companyFlagshipCounts[companyId] || 0
  if (count === 0) {
    errors.push(`Company '${companyId}' has NO model designated with 'isCompanyFlagship: true'.`)
  } else if (count > 1) {
    errors.push(`Company '${companyId}' has ${count} models marked as 'isCompanyFlagship: true'. Only 1 allowed.`)
  }
}

// `isLatestCheckpoint` is a single-lab claim, exactly like `isCompanyFlagship`.
// Without this rule, several records can carry the flag and consumers that
// resolve it (README, /companies, home) silently pick by array order instead
// of by release date.
for (const companyId of validCompanyIds) {
  const count = companyCheckpointCounts[companyId] || 0
  if (count > 1) {
    errors.push(
      `Company '${companyId}' has ${count} models marked as 'isLatestCheckpoint: true'. Only 1 allowed - the lab's newest release.`
    )
  }
}

// Every lab's published `latestFlagship` string is rendered verbatim on
// /companies and the README. If it does not match a model name, the registry
// advertises a model it does not contain.
for (const [companyId, company] of Object.entries(companies)) {
  if (!company.latestFlagship) {
    errors.push(`Company '${companyId}' has no 'latestFlagship' label.`)
    continue
  }
  const names = companyModelNames[companyId]
  if (!names || !names.has(company.latestFlagship)) {
    errors.push(
      `Company '${companyId}': latestFlagship '${company.latestFlagship}' does not match any model name in that lab. Valid: ${names ? Array.from(names).join(", ") : "(none)"}`
    )
  }
}

if (errors.length > 0) {
  console.error(`\n❌ Validation failed with ${errors.length} error(s):`)
  errors.forEach((e) => console.error(`  - ${e}`))
  process.exit(1)
} else {
  console.log(
    `\n✔ Dataset verified successfully: ${modelsData.length} models across ${validCompanyIds.size} laboratories.`
  )
  const statusCounts = {}
  modelsData.forEach((m) => {
    statusCounts[m.verificationStatus] = (statusCounts[m.verificationStatus] || 0) + 1
  })
  console.log(`  Verification: ${Object.entries(statusCounts).map(([k, v]) => `${k}=${v}`).join(", ")}.`)

  // Automatically synchronize README.md table
  try {
    const { execFileSync } = require("child_process")
    execFileSync(process.execPath, [path.resolve(__dirname, "write-revision.js")], { stdio: "inherit" })
    execFileSync(process.execPath, [path.resolve(__dirname, "sync-readme.js")], { stdio: "inherit" })
  } catch (err) {
    console.warn("⚠️ Note: Could not auto-sync README table:", err.message)
  }

  process.exit(0)
}
