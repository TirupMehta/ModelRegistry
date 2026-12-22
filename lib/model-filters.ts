import type { ModelItem } from "@/data/models"
import type { ModelCore } from "@/lib/model-list"
import { isUsdPriced } from "@/lib/utils"

export type ModelSort = "default" | "newest" | "context" | "price" | "name"

export interface ModelFilters {
  lab: string
  weights: "all" | "open" | "closed"
  modality: string
  minContext: string
  maxInputPrice: string
  sort: ModelSort
}

export const DEFAULT_MODEL_FILTERS: ModelFilters = {
  lab: "all",
  weights: "all",
  modality: "all",
  minContext: "",
  maxInputPrice: "",
  sort: "default",
}

export function hasActiveModelFilters(filters: ModelFilters): boolean {
  return filters.lab !== "all" || filters.weights !== "all" ||
    filters.modality !== "all" || filters.minContext !== "" ||
    filters.maxInputPrice !== "" || filters.sort !== "default"
}

export function filterModels<T extends ModelCore>(models: T[], filters: ModelFilters, preserveInputOrder = false): T[] {
  const rawMinContext = filters.minContext === "" ? null : Number(filters.minContext)
  const minContext = rawMinContext !== null && Number.isFinite(rawMinContext) ? rawMinContext : null
  const rawMaxPrice = filters.maxInputPrice === "" ? null : Number(filters.maxInputPrice)
  const maxPrice = rawMaxPrice !== null && Number.isFinite(rawMaxPrice) ? rawMaxPrice : null
  const result = models.filter((model) => {
    if (filters.lab !== "all" && model.companyId !== filters.lab) return false
    if (filters.weights === "open" && !model.openWeights) return false
    if (filters.weights === "closed" && model.openWeights) return false
    if (filters.modality !== "all" && !model.modalities.includes(filters.modality as ModelItem["modalities"][number])) return false
    if (minContext !== null && model.contextWindowTokens < minContext * 1000) return false
    // Per-second and other non-token prices are intentionally excluded from this token-price filter.
    if (maxPrice !== null && (model.pricingUnit || !isUsdPriced(model) || model.pricing.input > maxPrice)) return false
    return true
  })

  if (!preserveInputOrder) {
    switch (filters.sort) {
      case "newest": result.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || a.name.localeCompare(b.name)); break
      case "context": result.sort((a, b) => b.contextWindowTokens - a.contextWindowTokens || a.name.localeCompare(b.name)); break
      case "price":
        result.sort((a, b) => {
          const aComparable = !a.pricingUnit && isUsdPriced(a)
          const bComparable = !b.pricingUnit && isUsdPriced(b)
          if (aComparable !== bComparable) return aComparable ? -1 : 1
          return (aComparable ? a.pricing.input - b.pricing.input : 0) || a.name.localeCompare(b.name)
        })
        break
      case "name": result.sort((a, b) => a.name.localeCompare(b.name)); break
    }
  }
  return result
}
