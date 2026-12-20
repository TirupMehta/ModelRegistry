import { modelsData, type ModelItem } from "@/data/models"
import {
  INDEPENDENT_EVALUATOR,
  independentRecords,
  type SpecialistBoardId,
} from "@/data/independent-benchmarks"
import { isCurrent } from "./currency"

/**
 * Specialist boards: the independent evaluator's own rankings for models that
 * do not produce a text answer, built from the structured reading stored on
 * each model's evaluator extra. Every number and displayed string is copied
 * from the evaluator's page; the registry only sorts and formats it.
 */

export type SpecialistColumnFormat = "integer" | "percent" | "seconds" | "usd" | "ms"

export interface SpecialistColumn {
  key: string
  label: string
  align: "left" | "right"
  kind: "score" | "scoreInterval" | "rank" | "metric"
  metric?: string
  format?: SpecialistColumnFormat
}

export interface SpecialistEntry {
  model: ModelItem
  score: number
  interval?: number
  /** Evaluator-printed place range, when printed. */
  rank?: number
  rankHigh?: number
  of?: number
  /** Competition rank across the tracked entries on this board (ties share a place). */
  fieldRank: number
  metrics: Record<string, number>
  sourceUrl: string
  sourceNote: string
  /** The evaluator's printed one-line summary, kept verbatim for provenance. */
  displayValue: string
}

export type SpecialistSlug = "voice" | "video" | "decisions"

export interface SpecialistBoard {
  id: SpecialistBoardId
  slug: SpecialistSlug
  path: `/best/${SpecialistSlug}`
  kicker: string
  title: string
  shortTitle: string
  question: string
  lead: string
  measure: string
  caveat: string
  sourceName: string
  sourceUrl: string
  retrievedAt: string
  columns: SpecialistColumn[]
  entries: SpecialistEntry[]
}

interface BoardDefinition {
  slug: SpecialistSlug
  kicker: string
  title: string
  shortTitle: string
  question: string
  lead: string
  measure: string
  caveat: string
  sourceName: string
  sourceUrl: string
  columns: SpecialistColumn[]
}

const BOARD_ORDER: SpecialistBoardId[] = ["speech-to-speech", "text-to-video", "decision-index"]

const BOARDS: Record<SpecialistBoardId, BoardDefinition> = {
  "speech-to-speech": {
    slug: "voice",
    kicker: "Voice models",
    title: "Best voice model for real-time conversation",
    shortTitle: "Best voice model",
    question: "Which voice model is best for real-time conversation?",
    lead: "Speech-in, speech-out models ranked by the independent Artificial Analysis Speech-to-Speech Index, which combines speech reasoning, task success, arena preference and conversational dynamics. Only voice models the registry tracks are shown.",
    measure: "the Artificial Analysis Speech-to-Speech Index (0-100)",
    caveat:
      "The index is a weighted composite of reasoning, task success, human preference and conversational dynamics, not a guarantee for any single use case. Cost is the evaluator's cost per hour of input audio on the Big Bench Audio subset, and it moves with the backend model and provider. A point of difference is not a guarantee of better conversation.",
    sourceName: "Artificial Analysis Speech-to-Speech leaderboard",
    sourceUrl: "https://artificialanalysis.ai/models/speech-to-speech",
    columns: [
      { key: "index", label: "S2S Index", align: "right", kind: "score" },
      { key: "reasoning", label: "Speech reasoning", align: "right", kind: "metric", metric: "speechReasoning", format: "percent" },
      { key: "dynamics", label: "Dynamics", align: "right", kind: "metric", metric: "conversationalDynamics", format: "percent" },
      { key: "task", label: "Task success", align: "right", kind: "metric", metric: "taskSuccess", format: "percent" },
      { key: "arena", label: "Arena Elo", align: "right", kind: "metric", metric: "arenaElo", format: "integer" },
      { key: "ttfa", label: "First audio", align: "right", kind: "metric", metric: "timeToFirstAudio", format: "seconds" },
      { key: "cost", label: "$ / hour audio", align: "right", kind: "metric", metric: "costPerHour", format: "usd" },
    ],
  },
  "text-to-video": {
    slug: "video",
    kicker: "Video models",
    title: "Best AI model for text-to-video generation",
    shortTitle: "Best text-to-video model",
    question: "Which AI model generates the best video from a text prompt?",
    lead: "Text-to-video models ranked by the Artificial Analysis Video Arena (AA-Video-T2V v2.1), an Elo built from blind pairwise human preference votes on clips generated from the same prompts. Only tracked models with a reading on the evaluator's board are listed.",
    measure: "the Artificial Analysis Video Arena (AA-Video-T2V v2.1) Elo from blind human preference votes",
    caveat:
      "Video Arena is a human-preference score, not a correctness or prompt-adherence test, and its ranks are the evaluator's printed ranges rather than a strict order. Prices are list prices per minute from the evaluator's board. A model missing from this board has no published reading, not a zero score.",
    sourceName: "Artificial Analysis Video Arena (text-to-video)",
    sourceUrl: "https://artificialanalysis.ai/video/leaderboard/text-to-video",
    columns: [
      { key: "elo", label: "Elo", align: "right", kind: "scoreInterval" },
      { key: "rank", label: "Evaluator rank", align: "right", kind: "rank" },
      { key: "votes", label: "Votes", align: "right", kind: "metric", metric: "samples", format: "integer" },
      { key: "price", label: "Price / min", align: "right", kind: "metric", metric: "costPerMinuteUsd", format: "usd" },
    ],
  },
  "decision-index": {
    slug: "decisions",
    kicker: "Decision models",
    title: "Best decision model for fast, calibrated choices",
    shortTitle: "Best decision model",
    question: "Which decision model is best for routing, classification and scoring?",
    lead: "Decision models return calibrated probabilities or scores for fixed questions instead of writing an answer. They are ranked by the independent Artificial Analysis Decision Index, with the evaluator's measured time and cost per 1M tasks.",
    measure: "the Artificial Analysis Decision Index (0-100), with the evaluator's time and cost per 1M tasks",
    caveat:
      "Decision models are not chat models: they answer named questions with probabilities and are billed for input tokens only. The Decision Index is the evaluator's separate composite and is not part of the ModelRegistry Score. Cost is per 1M tasks on that index, not a token list price.",
    sourceName: "Artificial Analysis Decision Index",
    sourceUrl: "https://artificialanalysis.ai/leaderboards/models",
    columns: [
      { key: "index", label: "Decision Index", align: "right", kind: "score" },
      { key: "rank", label: "AA rank", align: "right", kind: "rank" },
      { key: "time", label: "Time / task", align: "right", kind: "metric", metric: "timePerTaskMs", format: "ms" },
      { key: "cost", label: "$ / 1M tasks", align: "right", kind: "metric", metric: "costPerMillionTasksUsd", format: "usd" },
    ],
  },
}

function trimNumber(value: number, digits = 1): string {
  return String(Number(value.toFixed(digits)))
}

export function specialistCell(entry: SpecialistEntry, column: SpecialistColumn): string {
  if (column.kind === "score") return String(entry.score)
  if (column.kind === "scoreInterval") {
    return typeof entry.interval === "number" ? `${entry.score} ±${entry.interval}` : String(entry.score)
  }
  if (column.kind === "rank") {
    const low = entry.rank ?? entry.fieldRank
    const high = entry.rankHigh
    const range = typeof high === "number" && high !== low ? `${low}–${high}` : String(low)
    const of = entry.of
    return typeof of === "number" ? `${range} / ${of}` : range
  }
  const raw = column.metric ? entry.metrics[column.metric] : undefined
  if (typeof raw !== "number" || !Number.isFinite(raw)) return "-"
  switch (column.format) {
    case "percent":
      return `${trimNumber(raw, 1)}%`
    case "seconds":
      return `${raw.toFixed(2)} s`
    case "usd":
      return raw === 0 ? "$0" : `$${raw.toFixed(2)}`
    case "ms":
      return `${Math.round(raw)} ms`
    case "integer":
    default:
      return Math.round(raw).toLocaleString("en-US")
  }
}

/** The leader's headline number, formatted for the board's score column. */
export function specialistLeadValue(board: SpecialistBoard): string {
  const leader = board.entries[0]
  const column = board.columns.find((item) => item.kind === "score" || item.kind === "scoreInterval") ?? board.columns[0]
  return leader && column ? specialistCell(leader, column) : "-"
}

/** Build one specialist board from the structured readings on the independent records. */
export function buildSpecialistBoard(id: SpecialistBoardId, models: ModelItem[] = modelsData): SpecialistBoard {
  const def = BOARDS[id]
  const current = new Map(models.filter(isCurrent).map((model) => [model.id, model]))
  const seen = new Set<string>()
  const entries: SpecialistEntry[] = []

  for (const record of independentRecords) {
    const model = current.get(record.modelId)
    if (!model) continue
    for (const extra of record.extras ?? []) {
      const reading = extra.reading
      if (!reading || reading.board !== id) continue
      if (seen.has(model.id)) throw new Error(`Duplicate ${id} reading for ${model.id}`)
      seen.add(model.id)
      entries.push({
        model,
        score: reading.score,
        interval: reading.interval,
        rank: reading.rank,
        rankHigh: reading.rankHigh,
        of: reading.of,
        fieldRank: 0,
        metrics: { ...(reading.metrics ?? {}) },
        sourceUrl: extra.sourceUrl,
        sourceNote: extra.note,
        displayValue: extra.value,
      })
    }
  }

  entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    const rankA = a.rank ?? Number.POSITIVE_INFINITY
    const rankB = b.rank ?? Number.POSITIVE_INFINITY
    if (rankA !== rankB) return rankA - rankB
    return a.model.name.localeCompare(b.model.name)
  })
  for (const entry of entries) {
    entry.fieldRank = 1 + entries.filter((other) => other.score > entry.score).length
  }

  return {
    id,
    slug: def.slug,
    path: `/best/${def.slug}`,
    kicker: def.kicker,
    title: def.title,
    shortTitle: def.shortTitle,
    question: def.question,
    lead: def.lead,
    measure: def.measure,
    caveat: def.caveat,
    sourceName: def.sourceName,
    sourceUrl: def.sourceUrl,
    retrievedAt: INDEPENDENT_EVALUATOR.retrievedAt,
    columns: def.columns,
    entries,
  }
}

export function buildSpecialistBoards(models: ModelItem[] = modelsData): SpecialistBoard[] {
  return BOARD_ORDER.map((id) => buildSpecialistBoard(id, models))
}

/** Resolve a board from its URL slug (voice, video, decisions). */
export function specialistBoardBySlug(slug: string, models: ModelItem[] = modelsData): SpecialistBoard | null {
  const id = BOARD_ORDER.find((boardId) => BOARDS[boardId].slug === slug)
  return id ? buildSpecialistBoard(id, models) : null
}

/** Build-time page helper: a literal route slug that has no board is a bug. */
export function requireSpecialistBoard(slug: string): SpecialistBoard {
  const board = specialistBoardBySlug(slug)
  if (!board) throw new Error(`Unknown specialist board slug: ${slug}`)
  return board
}

/** The board a model appears on, for links from its model page. */
export function specialistBoardForModel(modelId: string): { path: string; label: string } | null {
  for (const id of BOARD_ORDER) {
    const board = buildSpecialistBoard(id)
    if (board.entries.some((entry) => entry.model.id === modelId)) {
      return { path: board.path, label: board.kicker }
    }
  }
  return null
}

/** Machine-readable projection for /api/v1/standing. Additive and derived from the boards. */
export function specialistStanding(models: ModelItem[] = modelsData) {
  return {
    source:
      "Artificial Analysis specialist boards (speech-to-speech, text-to-video, decision models). Not part of the ModelRegistry Score.",
    boards: buildSpecialistBoards(models).map((board) => ({
      id: board.id,
      slug: board.slug,
      path: board.path,
      title: board.title,
      source: board.sourceUrl,
      retrievedAt: board.retrievedAt,
      columns: board.columns.map((column) => ({
        key: column.key,
        label: column.label,
        kind: column.kind,
      })),
      rows: board.entries.map((entry) => ({
        place: entry.fieldRank,
        model: entry.model.name,
        id: entry.model.id,
        laboratory: entry.model.companyName,
        score: entry.score,
        interval: entry.interval ?? null,
        rank: entry.rank ?? entry.fieldRank,
        rankHigh: entry.rankHigh ?? null,
        of: entry.of ?? null,
        metrics: entry.metrics,
        printed: entry.displayValue,
      })),
    })),
  }
}
