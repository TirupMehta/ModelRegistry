/**
 * Independent benchmark results.
 *
 * Every other score in this registry is published by the laboratory that built
 * the model, on a harness it chose, with settings it did not always disclose.
 * These are different: one independent evaluator, Artificial Analysis, ran the
 * same suite with the same harness on every model, through the provider's own
 * API, at about the same time. That is the only kind of score that can be
 * ranked across laboratories without trusting the seller.
 *
 * Each record names the exact Artificial Analysis page it was read from, the
 * configuration that page reports (reasoning effort), and the retrieval date.
 * A value is copied as printed on that page. Nothing here is estimated, and a
 * blank is a number the page did not show, never a zero.
 *
 * Artificial Analysis may revise any figure, so `retrievedAt` is the age of the
 * evidence, not a live reading.
 */

export type IndependentBenchmarkKey =
  | "intelligenceIndex"
  | "aaBriefcase"
  | "automationBench"
  | "terminalBench41"
  | "frontierCode"
  | "omniscience"
  | "gdpPdf"
  | "hleDiamond"
  | "frontierPhysics"
  | "terminalBenchScience"
  | "arenaText"

/** The non-language-model boards built from evaluator extras. */
export type SpecialistBoardId = "speech-to-speech" | "decision-index" | "text-to-video"

/**
 * A numeric reading the evaluator prints beside one of its other leaderboards.
 * The display strings on the extra stay verbatim; this is the sortable copy.
 * Metric keys are owned by the board descriptors in lib/specialist.ts.
 */
export interface SpecialistReading {
  board: SpecialistBoardId
  score: number
  /** Printed 95% interval half-width, when the evaluator shows one. */
  interval?: number
  /** Printed place range from the evaluator's Range column, when it is wider than one place. */
  rank?: number
  rankHigh?: number
  of?: number
  metrics?: Record<string, number>
}

export interface IndependentExtra {
  label: string
  value: string
  note: string
  sourceUrl: string
  reading?: SpecialistReading
}

export interface IndependentBenchmarkInfo {
  key: IndependentBenchmarkKey
  label: string
  /** What a reader would call the capability. */
  domain: string
  unit: "index" | "percent" | "elo" | "net"
  /**
   * Whether the evaluator keeps the test set private, as its methodology page
   * states in the Private column. null: not a task test (human votes) or not a
   * test at all (the composite).
   */
  access: "private" | "public" | null
  /** Task count when the evaluator states it; used for the sampling-error band. */
  tasks: number | null
  /** One plain sentence on what is measured. */
  measures: string
}

export const INDEPENDENT_BENCHMARKS: IndependentBenchmarkInfo[] = [
  {
    key: "arenaText",
    label: "Text Arena (human preference)",
    domain: "Human preference in blind chat votes",
    unit: "elo",
    access: null,
    tasks: null,
    measures:
      "Elo from millions of blind side-by-side votes by real users on arena.ai. It measures what people prefer, not whether an answer is correct, and a second, different evaluator from the task benchmarks.",
  },
  {
    key: "intelligenceIndex",
    label: "AA Intelligence Index v5.1.1",
    domain: "Overall (evaluator's composite)",
    unit: "index",
    access: null,
    tasks: null,
    measures:
      "Artificial Analysis's own weighted composite of nine evaluations. It is their number and their weighting, not ModelRegistry's.",
  },
  {
    key: "terminalBench41",
    label: "Terminal-Bench 4.1",
    domain: "Agentic command-line work",
    unit: "percent",
    access: "public",
    tasks: 66,
    measures:
      "66 hard multi-step terminal tasks across software, ML, security and operations; version 4.1 re-scores the 4.0 runs with updated verifiers.",
  },
  {
    key: "frontierCode",
    label: "FrontierCode 2.0",
    domain: "Software engineering",
    unit: "percent",
    access: "private",
    tasks: 132,
    measures:
      "132 private tasks in real open-source repositories, graded on whether a maintainer would merge the change.",
  },
  {
    key: "hleDiamond",
    label: "HLE-Diamond",
    domain: "Expert knowledge and reasoning",
    unit: "percent",
    access: "public",
    tasks: 1000,
    measures: "1,000 expert-level questions from Humanity's Last Exam, half reasoning and half knowledge.",
  },
  {
    key: "frontierPhysics",
    label: "FrontierPhysics",
    domain: "Research-level physics",
    unit: "percent",
    access: "private",
    tasks: 54,
    measures:
      "54 private physics research tasks across nine domains: review the literature, plan and run simulations or analyses, and submit structured results with a manuscript.",
  },
  {
    key: "terminalBenchScience",
    label: "Terminal-Bench-Science 0.1",
    domain: "Scientific workflows",
    unit: "percent",
    access: "public",
    tasks: 70,
    measures: "70 expert-authored research workflows completed in a terminal.",
  },
  {
    key: "automationBench",
    label: "AutomationBench-AA v1.5",
    domain: "Business workflow automation",
    unit: "percent",
    access: "private",
    tasks: 100,
    measures: "100 private tasks across simulated SaaS workflows, each run three times, without breaking a guardrail.",
  },
  {
    key: "aaBriefcase",
    label: "AA-Briefcase v1.1",
    domain: "Agentic knowledge work",
    unit: "elo",
    access: "private",
    tasks: 91,
    measures: "Long-horizon business deliverables (spreadsheets, decks, memos), reported as an Elo.",
  },
  {
    key: "omniscience",
    label: "AA-Omniscience v1.1",
    domain: "Factual reliability",
    unit: "net",
    access: "private",
    tasks: null,
    measures:
      "Net score from -100 to 100: correct answers minus hallucinations, with no penalty for declining to answer.",
  },
  {
    key: "gdpPdf",
    label: "GDP.pdf v1.1",
    domain: "Long professional documents",
    unit: "percent",
    access: "public",
    tasks: 11,
    measures: "Reasoning over long real-world professional documents as an agent; v1.1 rewrites 40 criteria across 11 tasks.",
  },
]

export interface IndependentRecord {
  /** Registry model id. */
  modelId: string
  /** Name and configuration exactly as the evaluator labels it. */
  evaluatedAs: string
  /** The page the figures were read from. */
  sourceUrl: string
  values: Partial<Record<IndependentBenchmarkKey, number>>
  /** Evaluator's weighted cost per Intelligence Index task, USD. */
  costPerTask?: number
  /** Evaluator's time per Intelligence Index task, minutes. */
  minutesPerTask?: number
  /** True when the page printed rounded whole-number percentages. */
  rounded?: boolean
  /** Page the Text Arena figure was read from, when this record carries one. */
  arenaSourceUrl?: string
  /**
   * Date this row was read, when it is newer than the suite-wide retrieval.
   * Omitted means INDEPENDENT_EVALUATOR.retrievedAt.
   */
  retrievedAt?: string
  /** 95% half-width printed by the evaluator, in the score's own units. */
  uncertainty?: Partial<Record<IndependentBenchmarkKey, number>>
  /** Results that cannot be ranked inside the registry (too few models), shown as printed. */
  extras?: IndependentExtra[]
}

/** Where each test's private or public status was read, and when. */
export const TEST_ACCESS_SOURCE = {
  url: "https://artificialanalysis.ai/methodology/intelligence-benchmarking",
  checkedAt: "2026-12-20",
  statement:
    "Artificial Analysis lists AA-Briefcase, AutomationBench-AA, FrontierCode-AA 2.0, FrontierPhysics and AA-Omniscience as private test sets, and GDP.pdf, Terminal-Bench 4.1, Terminal-Bench-Science and HLE-Diamond as not private.",
} as const

export const INDEPENDENT_EVALUATOR = {
  name: "Artificial Analysis",
  url: "https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index",
  suite: "Intelligence Index v5.1.1",
  retrievedAt: "2026-12-25",
  method:
    "Same suite, same harness, run by the evaluator through each provider's own API. Reasoning effort is the setting the evaluator reports for the model, which differs by model.",
} as const

/** arena.ai blocks automated reads, so this source is refreshed by hand; asOf is the board's own date. */
export const ARENA_EVALUATOR = {
  name: "arena.ai Text Arena",
  url: "https://arena.ai/leaderboard/text",
  asOf: "2026-11-09",
} as const

const ARENA = "https://arena.ai/leaderboard/text"
// Comparison pages hold exactly two models. Four-way links stop resolving when
// the evaluator retires any one of the four, so every row below names a pair
// that still lists the configuration it was read for.
const AA = "https://artificialanalysis.ai/models/comparisons/"
const G_FLASH = `${AA}glm-5-3-flash-vs-qwen3-8-2-4t-a95b`
const G_BEAM = `${AA}claude-fable-5-2-vs-reflection-beam`
const G_GPT62 = `${AA}claude-fable-5-2-vs-gpt-6-2-sol`
const G_56 = `${AA}claude-opus-5-6-vs-claude-sonnet-5-6`
const G_GROK = `${AA}claude-fable-5-2-vs-grok-4-7`
const G_FABLE52 = `${AA}claude-fable-5-2-vs-claude-opus-5-6`
// The evaluator withdrew the Opus 5.5 and Sonnet 5.5 comparisons; their own pages still print the index and time.
const G_HAIKU = `${AA}claude-haiku-5-5-vs-claude-fable-5-2`
const G_KIMI = `${AA}claude-fable-5-2-vs-kimi-k3-1-pro`
const G_MIMO = `${AA}mimo-v2-6-pro-vs-mimo-v2-6-flash`
const G_TERRA = `${AA}gpt-6-1-terra-vs-gemini-4-argon`
const G_MUSE = `${AA}claude-fable-5-2-vs-muse-wonder`
const G_GLM = `${AA}claude-fable-5-2-vs-minimax-m3-1-flash`
const G_MISTRAL = `${AA}mistral-large-4-vs-nemotron-3-5-super-vl`
const G_MISTRAL5 = `${AA}mistral-5-0-flash-vs-mistral-5-0-nano`
const G_DSPRO = `${AA}deepseek-v4-pro-vs-nvidia-nemotron-3-ultra-550b-a55b`
const G_SPARK = `${AA}muse-spark-open-vs-claude-opus-5-6`
const G_HY4 = `${AA}tencent-hy4-vs-claude-opus-5-6`
const G_CARBON = "https://artificialanalysis.ai/models/releases/comparisons/claude-fable-5-2-vs-gemini-4-carbon"
const G_HYDROGEN = "https://artificialanalysis.ai/models/releases/comparisons/claude-fable-5-2-vs-gemini-4-hydrogen"
const G_NEON = "https://artificialanalysis.ai/models/releases/comparisons/claude-fable-5-2-vs-gemini-4-neon"
const G_HELIUM = "https://artificialanalysis.ai/models/comparisons/gemini-helium-vs-gemini-4-hydrogen"
const G_QWEN4MAX = "https://artificialanalysis.ai/models/releases/comparisons/qwen4-max-vs-claude-fable-5-2"
const G_M4 = "https://artificialanalysis.ai/models/releases/comparisons/minimax-m4-vs-glm-5-4"
const G_EMBER11 = "https://artificialanalysis.ai/models/releases/comparisons/muse-ember-1-1-vs-claude-haiku-5-5"
const G_ERGO = `${AA}claude-fable-5-2-vs-amazon-ergo`
const G_GLM54 = `${AA}claude-fable-5-2-vs-glm-5-4`
const G_QWEN435B = `${AA}claude-fable-5-2-vs-qwen4-35b-a3b`
const G_HY4FLASH = `${AA}claude-fable-5-2-vs-tencent-hy4-flash`

export const independentRecords: IndependentRecord[] = [
  {
    modelId: "claude-fable-5-2",
    evaluatedAs: "Claude Fable 5.2 (Max, Default Fallback)",
    sourceUrl: G_FABLE52,
    values: { intelligenceIndex: 62, aaBriefcase: 1778, automationBench: 81.3, terminalBench41: 62.1, frontierCode: 48.8, omniscience: 67, gdpPdf: 43.6, hleDiamond: 80.2, frontierPhysics: 32.9, terminalBenchScience: 74.8 },
    costPerTask: 32.67,
    minutesPerTask: 51.8,
  },
  {
    modelId: "claude-opus-5-5",
    evaluatedAs: "Claude Opus 5.5 (Max, Default Fallback)",
    sourceUrl: "https://artificialanalysis.ai/models/claude-opus-5-5",
    // Date of the last full read; only the index and time per task have been re-read since.
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 55, aaBriefcase: 1789, automationBench: 64.7, terminalBench41: 59.1, frontierCode: 46.9, omniscience: 48, gdpPdf: 39.4, hleDiamond: 67.9, frontierPhysics: 23.9, terminalBenchScience: 59 },
    costPerTask: 12.22,
    minutesPerTask: 27.6,
  },
  {
    modelId: "claude-sonnet-5-5",
    evaluatedAs: "Claude Sonnet 5.5 (Max, Default Fallback)",
    sourceUrl: "https://artificialanalysis.ai/models/claude-sonnet-5-5",
    // Date of the last full read; only the index and time per task have been re-read since.
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 52, aaBriefcase: 1804, automationBench: 69.3, terminalBench41: 65.2, frontierCode: 41.9, omniscience: 30, gdpPdf: 44, hleDiamond: 53.3, frontierPhysics: 23.4, terminalBenchScience: 53.3 },
    costPerTask: 12.25,
    minutesPerTask: 37.5,
  },
  {
    modelId: "claude-opus-5-6",
    evaluatedAs: "Claude Opus 5.6 (Max, Default Fallback)",
    sourceUrl: G_56,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 65, aaBriefcase: 1757, automationBench: 91.8, terminalBench41: 73.7, frontierCode: 50.9, omniscience: 69, gdpPdf: 42, hleDiamond: 75.9, frontierPhysics: 34.4, terminalBenchScience: 80 },
    costPerTask: 11.54,
    minutesPerTask: 26.6,
  },
  {
    modelId: "claude-sonnet-5-6",
    evaluatedAs: "Claude Sonnet 5.6 (Max, Default Fallback)",
    sourceUrl: G_56,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 59, aaBriefcase: 1731, automationBench: 83.4, terminalBench41: 62.6, frontierCode: 48.9, omniscience: 62, gdpPdf: 39.2, hleDiamond: 65.7, frontierPhysics: 27, terminalBenchScience: 71 },
    costPerTask: 7.96,
    minutesPerTask: 22,
  },
  {
    modelId: "claude-haiku-5-5",
    evaluatedAs: "Claude Haiku 5.5 (Max)",
    sourceUrl: G_HAIKU,
    values: { intelligenceIndex: 34, aaBriefcase: 1567, automationBench: 45.9, terminalBench41: 34.3, frontierCode: 34.9, omniscience: 12, gdpPdf: 35.8, hleDiamond: 29.6, frontierPhysics: 5.9, terminalBenchScience: 20 },
    costPerTask: 2.28,
    minutesPerTask: 18.3,
  },
  {
    modelId: "gpt-6-3-astra",
    evaluatedAs: "GPT-6.3 Astra (Max)",
    sourceUrl: "https://artificialanalysis.ai/models/comparisons/gpt-6-3-astra-vs-gpt-6-2-sol",
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 61, aaBriefcase: 1748, automationBench: 82.4, terminalBench41: 66.2, frontierCode: 48.4, omniscience: 43, gdpPdf: 47.6, hleDiamond: 73.9, frontierPhysics: 35.2, terminalBenchScience: 82.9 },
    costPerTask: 8.71,
    minutesPerTask: 18.9,
  },
  {
    modelId: "gpt-6-2-sol",
    evaluatedAs: "GPT-6.2 Sol (Max)",
    sourceUrl: G_GPT62,
    values: { intelligenceIndex: 54, aaBriefcase: 1607, automationBench: 68.9, terminalBench41: 60.1, frontierCode: 44.4, omniscience: 40, gdpPdf: 44.8, hleDiamond: 64, frontierPhysics: 21.8, terminalBenchScience: 67.6 },
    costPerTask: 1.14,
    minutesPerTask: 12.1,
  },
  {
    modelId: "gpt-6-1-terra",
    evaluatedAs: "GPT-6.1 Terra (Max)",
    sourceUrl: G_TERRA,
    values: { intelligenceIndex: 47, aaBriefcase: 1396, automationBench: 64, terminalBench41: 56.6, frontierCode: 42.1, omniscience: 30, gdpPdf: 42.6, hleDiamond: 47.3, frontierPhysics: 15.1, terminalBenchScience: 58.1 },
    costPerTask: 1.08,
    minutesPerTask: 17.8,
  },
  {
    modelId: "gemini-4-argon",
    evaluatedAs: "Gemini 4 Argon (High)",
    sourceUrl: G_TERRA,
    values: { aaBriefcase: 1480, automationBench: 76.6, terminalBench41: 58.1, frontierCode: 25.7, omniscience: 46, hleDiamond: 56.7, terminalBenchScience: 52.9 },
  },
  {
    modelId: "gemini-4-carbon",
    evaluatedAs: "Gemini 4 Carbon (High)",
    sourceUrl: G_CARBON,
    values: { intelligenceIndex: 55, aaBriefcase: 1611, automationBench: 77.5, terminalBench41: 66.7, frontierCode: 40.6, omniscience: 54, gdpPdf: 41.2, hleDiamond: 69.1, frontierPhysics: 12.7, terminalBenchScience: 65.7 },
    costPerTask: 8.75,
    minutesPerTask: 29.5,
  },
  {
    modelId: "gemini-4-hydrogen",
    evaluatedAs: "Gemini 4 Hydrogen (Xhigh)",
    sourceUrl: G_HYDROGEN,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 51, aaBriefcase: 1560, automationBench: 85.4, terminalBench41: 56.1, frontierCode: 39, omniscience: 46, gdpPdf: 38, hleDiamond: 58.8, frontierPhysics: 14.8, terminalBenchScience: 55.2 },
    costPerTask: 3.74,
    minutesPerTask: 14,
  },
  {
    modelId: "gemini-4-neon",
    evaluatedAs: "Gemini 4 Neon (Xhigh)",
    sourceUrl: G_NEON,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 59, aaBriefcase: 1691, automationBench: 89.3, terminalBench41: 65.2, frontierCode: 44.4, omniscience: 55, gdpPdf: 41, hleDiamond: 71.3, frontierPhysics: 24.6, terminalBenchScience: 71.9 },
    costPerTask: 7.54,
    minutesPerTask: 20.7,
  },
  {
    // Read on Intelligence Index v5.1 (published Dec 18, 2026): nine constituent
    // evaluations, with FrontierPhysics in place of CritPt v2 and GDP.pdf v1.1.
    modelId: "gemini-helium",
    evaluatedAs: "Gemini Helium (Xhigh)",
    sourceUrl: G_HELIUM,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 55, aaBriefcase: 1751, automationBench: 85.2, terminalBench41: 62.1, frontierCode: 40.2, omniscience: 48, gdpPdf: 37.4, hleDiamond: 64.7, frontierPhysics: 20.1, terminalBenchScience: 62.4 },
    costPerTask: 3.8,
    minutesPerTask: 11.9,
  },
  {
    // One column, no reasoning variants: the evaluator lists the model once, at
    // its default reasoning effort, which Alibaba documents as "high".
    modelId: "qwen4-max",
    evaluatedAs: "Qwen4 Max",
    sourceUrl: G_QWEN4MAX,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 39, aaBriefcase: 1676, automationBench: 73.6, terminalBench41: 49.5, frontierCode: 26.5, omniscience: 28, gdpPdf: 35, hleDiamond: 44.9, frontierPhysics: 2.5, terminalBenchScience: 23.3 },
    costPerTask: 3.65,
    minutesPerTask: 24.7,
  },
  {
    modelId: "grok-4-7",
    evaluatedAs: "Grok 4.7 (Xhigh)",
    sourceUrl: G_GROK,
    values: { intelligenceIndex: 34, aaBriefcase: 1629, automationBench: 68.7, terminalBench41: 25.3, frontierCode: 28.9, omniscience: 31, gdpPdf: 45.2, hleDiamond: 23.2, frontierPhysics: 5.7, terminalBenchScience: 13.3 },
    costPerTask: 16.07,
    minutesPerTask: 32.7,
  },
  {
    modelId: "kimi-k3-1-pro",
    evaluatedAs: "Kimi K3.1 Pro",
    sourceUrl: G_KIMI,
    values: { intelligenceIndex: 43, aaBriefcase: 1662, automationBench: 73.2, terminalBench41: 69.2, frontierCode: 25.5, omniscience: 30, gdpPdf: 50.6, hleDiamond: 37.3, frontierPhysics: 5, terminalBenchScience: 34.3 },
    costPerTask: 4.55,
    minutesPerTask: 41.4,
  },
  {
    modelId: "mimo-v2-6-pro",
    evaluatedAs: "MiMo-V2.6-Pro",
    sourceUrl: G_MIMO,
    values: { intelligenceIndex: 27, aaBriefcase: 1508, automationBench: 56.2, terminalBench41: 35.9, frontierCode: 24, omniscience: -4, gdpPdf: 35.6, hleDiamond: 15.2, frontierPhysics: 1.9, terminalBenchScience: 5.7 },
    costPerTask: 0.32,
    minutesPerTask: 42.7,
  },
  {
    modelId: "mimo-v2-6-flash",
    evaluatedAs: "MiMo-V2.6-Flash",
    sourceUrl: G_MIMO,
    values: { aaBriefcase: 1487, automationBench: 52.4, terminalBench41: 23.7, frontierCode: 21.6, omniscience: -11, hleDiamond: 13.7, terminalBenchScience: 4.3 },
  },
  {
    modelId: "muse-ember-1-1",
    evaluatedAs: "Muse Ember 1.1 (Max)",
    sourceUrl: G_EMBER11,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 37, aaBriefcase: 1568, automationBench: 61.4, terminalBench41: 54, frontierCode: 29.7, omniscience: 7, gdpPdf: 43, hleDiamond: 29, frontierPhysics: 7, terminalBenchScience: 29 },
    costPerTask: 0.0932,
    minutesPerTask: 6.9,
  },
  {
    modelId: "muse-wonder",
    evaluatedAs: "Muse Wonder (Max)",
    sourceUrl: G_MUSE,
    values: { intelligenceIndex: 40, aaBriefcase: 1659, automationBench: 56, terminalBench41: 53.5, frontierCode: 27.9, omniscience: 25, gdpPdf: 46.2, hleDiamond: 39, frontierPhysics: 10.3, terminalBenchScience: 28.6 },
    costPerTask: 8.32,
    minutesPerTask: 12.5,
  },
  {
    modelId: "muse-spark-open",
    evaluatedAs: "Muse Spark Open (Xhigh)",
    sourceUrl: G_SPARK,
    values: { aaBriefcase: 1283, automationBench: 41.3, terminalBench41: 8.1, frontierCode: 7.6, omniscience: 26, gdpPdf: 29.2, hleDiamond: 26.3, terminalBenchScience: 1.9 },
  },
  {
    modelId: "mistral-large-4",
    evaluatedAs: "Mistral Large 4 (High)",
    sourceUrl: G_MISTRAL,
    values: { intelligenceIndex: 24, aaBriefcase: 1343, automationBench: 58.8, terminalBench41: 24.7, frontierCode: 15, omniscience: 5, gdpPdf: 32.2, hleDiamond: 17.3, frontierPhysics: 2, terminalBenchScience: 4.3 },
    costPerTask: 2.77,
    minutesPerTask: 16.3,
  },
  {
    modelId: "minimax-m3-1-flash",
    evaluatedAs: "MiniMax-M3.1-Flash",
    sourceUrl: G_GLM,
    values: { aaBriefcase: 1471, automationBench: 67.3, terminalBench41: 25.8, frontierCode: 20.8, omniscience: -6, hleDiamond: 28.1, terminalBenchScience: 3.3 },
  },
  {
    modelId: "minimax-m4",
    evaluatedAs: "MiniMax-M4 (max)",
    sourceUrl: G_M4,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 43, aaBriefcase: 1623, automationBench: 71.4, terminalBench41: 58.6, frontierCode: 32.9, omniscience: 16, gdpPdf: 35.6, hleDiamond: 43.7, frontierPhysics: 4.6, terminalBenchScience: 46.2 },
    costPerTask: 1.8,
    minutesPerTask: 32.9,
  },
  {
    modelId: "nemotron-3-5-super-vl",
    evaluatedAs: "Nemotron 3.5 Super VL",
    sourceUrl: G_MISTRAL,
    values: { intelligenceIndex: 13, aaBriefcase: 999, automationBench: 12, terminalBench41: 0, frontierCode: 6.1, omniscience: -3, gdpPdf: 15.6, hleDiamond: 8.8, frontierPhysics: 0, terminalBenchScience: 0 },
    costPerTask: 0.88,
    minutesPerTask: 5.4,
  },
  {
    modelId: "deepseek-v4-pro-0813",
    evaluatedAs: "DeepSeek V4 Pro 0813 (Max)",
    sourceUrl: G_DSPRO,
    values: { aaBriefcase: 1250, automationBench: 52.7, terminalBench41: 14.1, frontierCode: 17.1, omniscience: -6, hleDiamond: 19.5, terminalBenchScience: 5.7 },
  },
  {
    modelId: "nemotron-3-ultra",
    evaluatedAs: "Nemotron 3 Ultra",
    sourceUrl: G_DSPRO,
    values: { aaBriefcase: 880, automationBench: 6.1, terminalBench41: 0.5, frontierCode: 1.1, omniscience: 3, gdpPdf: 10.8, hleDiamond: 8.5, terminalBenchScience: 0 },
  },
  {
    modelId: "tencent-hy4",
    evaluatedAs: "Tencent Hy4",
    sourceUrl: G_HY4,
    values: { intelligenceIndex: 32, aaBriefcase: 1441, automationBench: 69, terminalBench41: 37.9, frontierCode: 31.2, omniscience: 5, gdpPdf: 40, hleDiamond: 32.7, frontierPhysics: 4.6, terminalBenchScience: 12.9 },
    costPerTask: 1.19,
    minutesPerTask: 15.1,
  },
  {
    modelId: "beam-1",
    evaluatedAs: "Beam 1.0",
    sourceUrl: G_BEAM,
    values: { intelligenceIndex: 15, aaBriefcase: 976, automationBench: 43.5, terminalBench41: 3, frontierCode: 5.1, omniscience: 2, gdpPdf: 23.4, hleDiamond: 12.8, frontierPhysics: 0.4, terminalBenchScience: 0.5 },
    costPerTask: 0.5,
    minutesPerTask: 1.7,
  },
  {
    modelId: "glm-5-3-flash",
    evaluatedAs: "GLM-5.3-Flash",
    sourceUrl: G_FLASH,
    values: { intelligenceIndex: 26, aaBriefcase: 1443, automationBench: 54, terminalBench41: 32.8, frontierCode: 17.2, omniscience: 1, gdpPdf: 30.8, hleDiamond: 18.2, frontierPhysics: 1.5, terminalBenchScience: 4.8 },
    costPerTask: 0.81,
    minutesPerTask: 37.4,
  },
  {
    // Read from a working comparison page after the evaluator withdrew the model-only layout.
    modelId: "amazon-ergo-1-0",
    evaluatedAs: "Amazon Ergo",
    sourceUrl: G_ERGO,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 35, aaBriefcase: 1627, automationBench: 70.1, terminalBench41: 50, frontierCode: 28.8, omniscience: 19, gdpPdf: 24.6, hleDiamond: 20.5, frontierPhysics: 1.4, terminalBenchScience: 20.5 },
    costPerTask: 2.15,
    minutesPerTask: 9.9,
  },
  {
    // Read from a working comparison page after the evaluator withdrew the model-only layout.
    modelId: "glm-5-4",
    evaluatedAs: "GLM-5.4 (Max)",
    sourceUrl: G_GLM54,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 37, aaBriefcase: 1652, automationBench: 57.6, terminalBench41: 46.5, frontierCode: 28.2, omniscience: 17, gdpPdf: 42.8, hleDiamond: 36.9, frontierPhysics: 2.2, terminalBenchScience: 24.8 },
    costPerTask: 6.57,
    minutesPerTask: 16.2,
  },
  {
    // Read from a working comparison page after the evaluator withdrew the model-only layout.
    modelId: "qwen4-35b-a3b",
    evaluatedAs: "Qwen4 35B A3B (Xhigh)",
    sourceUrl: G_QWEN435B,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 24, aaBriefcase: 1489, automationBench: 49.1, terminalBench41: 21.7, frontierCode: 16.1, omniscience: 2, gdpPdf: 31.4, hleDiamond: 11.1, frontierPhysics: 2, terminalBenchScience: 5.2 },
    costPerTask: 0.69,
    minutesPerTask: 48.9,
  },
  {
    // The evaluator has run only part of its suite on this model: published as a partial row.
    modelId: "qwen-3-8-2-4t-a95b",
    evaluatedAs: "Qwen3.8 2.4T A95B",
    sourceUrl: G_FLASH,
    values: { aaBriefcase: 1425, terminalBench41: 11.1, omniscience: 8, hleDiamond: 20.1 },
  },
  {
    modelId: "mistral-5-flash",
    evaluatedAs: "Mistral 5 Flash (Max)",
    sourceUrl: G_MISTRAL5,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 37, aaBriefcase: 1673, automationBench: 79.3, terminalBench41: 44.4, frontierCode: 24.9, omniscience: 8, gdpPdf: 47.8, hleDiamond: 32.7, frontierPhysics: 2.1, terminalBenchScience: 23.3 },
    costPerTask: 0.97,
    minutesPerTask: 14.8,
  },
  {
    modelId: "mistral-5-nano",
    evaluatedAs: "Mistral 5 Nano (Max)",
    sourceUrl: G_MISTRAL5,
    retrievedAt: "2026-12-25",
    values: { intelligenceIndex: 34, aaBriefcase: 1590, automationBench: 75.2, terminalBench41: 33.8, frontierCode: 28.2, omniscience: 6, gdpPdf: 45.6, hleDiamond: 24.6, frontierPhysics: 2.9, terminalBenchScience: 19 },
    costPerTask: 0.57,
    minutesPerTask: 7.8,
  },
  {
    // First evaluated after the v5.1 suite shipped; the earlier not-evaluated note is removed below.
    modelId: "tencent-hy4-flash",
    evaluatedAs: "Tencent Hy4 Flash",
    sourceUrl: G_HY4FLASH,
    values: { intelligenceIndex: 22, aaBriefcase: 1324, automationBench: 59.7, terminalBench41: 17.2, frontierCode: 20, omniscience: -25, gdpPdf: 37.8, hleDiamond: 17.9, frontierPhysics: 1.1, terminalBenchScience: 4.3 },
    costPerTask: 0.0675,
    minutesPerTask: 6.6,
  },
]

/* Text Arena (arena.ai), leaderboard dated 2026-11-09. Score is Elo with the 95% half-width printed. */
const arenaText: Record<string, { elo: number; ci: number; label: string }> = {
  "gemini-4-carbon": { elo: 1526, ci: 10, label: "Gemini 4 Carbon (High), preliminary" },
  "gemini-4-argon": { elo: 1522, ci: 5, label: "Gemini 4 Argon (High)" },
  "muse-wonder": { elo: 1511, ci: 6, label: "Muse Wonder (Max)" },
  "claude-opus-5-5": { elo: 1506, ci: 6, label: "Claude Opus 5.5 (High)" },
  "kimi-k3-1-pro": { elo: 1483, ci: 11, label: "Kimi K3.1 Pro (Max)" },
  "mimo-v2-6-pro": { elo: 1480, ci: 9, label: "MiMo-V2.6-Pro" },
  "claude-sonnet-5-5": { elo: 1472, ci: 6, label: "Claude Sonnet 5.5 (xHigh)" },
  "deepseek-v4-pro-0813": { elo: 1464, ci: 7, label: "DeepSeek-V4-Pro (High, 20260813)" },
  "mimo-v2-6-flash": { elo: 1448, ci: 5, label: "MiMo-V2.6-Flash" },
  "grok-4-7": { elo: 1442, ci: 5, label: "Grok 4.7 (xHigh)" },
  "beam-1": { elo: 1435, ci: 10, label: "Beam 1.0 501B A23B" },
  "mistral-large-4": { elo: 1423, ci: 9, label: "Mistral Large 4" },
  "claude-haiku-5-5": { elo: 1422, ci: 6, label: "Claude Haiku 5.5 (High)" },
  "nemotron-3-ultra": { elo: 1426, ci: 7, label: "NVIDIA-Nemotron-3-Ultra-550B-A55B (NVFP4)" },
  "nemotron-3-5-super-vl": { elo: 1415, ci: 10, label: "NVIDIA-Nemotron-3.5-Super-VL-120B-A12B (NVFP4), preliminary" },
}
for (const [modelId, row] of Object.entries(arenaText)) {
  const record = independentRecords.find((candidate) => candidate.modelId === modelId)
  if (!record) continue
  record.values.arenaText = row.elo
  record.arenaSourceUrl = ARENA
  record.uncertainty = { ...(record.uncertainty ?? {}), arenaText: row.ci }
}

/* Results with too few registry models to rank, shown on the model page as printed. */
const AA_T2I = "https://artificialanalysis.ai/image/leaderboard/text-to-image"
const AA_T2V = "https://artificialanalysis.ai/video/leaderboard/text-to-video"
const AA_S2S = "https://artificialanalysis.ai/models/speech-to-speech"
const AA_STT = "https://artificialanalysis.ai/speech-to-text"
const AA_DECISION_MS = "https://artificialanalysis.ai/decision-models/microsoft-decision-1-1"
const AA_DECISION_MS1 = "https://artificialanalysis.ai/decision-models/microsoft-decision-1"
const AA_DECISION_JEV = "https://artificialanalysis.ai/decision-models/jev-1-14"
const AA_DECISION_GD2 = "https://artificialanalysis.ai/decision-models/gemini-decision-2"
const AA_DECISION_NV = "https://artificialanalysis.ai/decision-models/nemotron-3-5-decision"
const mediaExtras: Record<string, IndependentExtra[]> = {
  "nano-banana-pro": [
    { label: "AA text-to-image arena", value: "Elo 1117 ±10, rank 19 to 24", note: "Printed as Nano Banana Pro (Gemini 3 Pro Image), 16,817 samples, AA-Image-T2I v2.1.", sourceUrl: AA_T2I },
  ],
  "veo-3-1": [
    { label: "AA text-to-video arena", value: "Elo 964 ±15, rank 25 to 26 (2026-12-11 read; model retired)", note: "Printed as Veo 3.1. Retained as the historical reading for a retired model.", sourceUrl: AA_T2V },
  ],
  "gemini-omni-1-2-flash": [
    { label: "AA text-to-video arena", value: "Elo 1148 ±11, rank 8 to 15 of 44; 8,349 samples; $6.26 per minute", note: "Printed as Gemini Omni Flash 1.2 on AA-Video-T2V v2.1 (95% interval 1137 to 1159).", sourceUrl: AA_T2V, reading: { board: "text-to-video", score:1148, interval:11, rank:8, rankHigh:15, of:44, metrics: { samples:8349, costPerMinuteUsd:6.26 } } },
  ],
  "kling-3-0": [
    { label: "AA text-to-video arena", value: "Elo 1011 ±11, rank 31 to 32 of 44; 8,333 samples; $8.40 per minute", note: "Printed as Kling 3.0 Omni 1080p (Pro). The Kling 3.0 1080p (Pro) variant is the board's fixed 1000 anchor.", sourceUrl: AA_T2V, reading: { board: "text-to-video", score:1011, interval:11, rank:31, rankHigh:32, of:44, metrics: { samples:8333, costPerMinuteUsd:8.4 } } },
  ],
  "grok-voice-3": [
    { label: "AA speech-to-speech index", value: "86; speech reasoning 98.5%; conversational dynamics 97.0%; agentic performance 71.6%; arena Elo 1059; task success 94.8%; 0.81 s to first audio; $4.80 per hour of input audio", note: "Printed as Grok Voice 3.0.", sourceUrl: AA_S2S, reading: { board: "speech-to-speech", score:86, metrics: { speechReasoning:98.5, conversationalDynamics:97.0, agenticPerformance:71.6, arenaElo:1059, taskSuccess:94.8, timeToFirstAudio:0.81, costPerHour:4.8 } } },
  ],
  "gemini-3-8-live-extended-thinking": [
    { label: "AA speech-to-speech index", value: "79; speech reasoning 97.7%; conversational dynamics 91.9%; agentic performance 68.6%; arena Elo 901; task success 86.2%; 1.35 s to first audio; $3.50 per hour of input audio", note: "Printed as Gemini 3.8 Live Extended Thinking (High).", sourceUrl: AA_S2S, reading: { board: "speech-to-speech", score:79, metrics: { speechReasoning:97.7, conversationalDynamics:91.9, agenticPerformance:68.6, arenaElo:901, taskSuccess:86.2, timeToFirstAudio:1.35, costPerHour:3.5 } } },
  ],
  "gemini-4-live": [
    { label: "AA speech-to-speech index", value: "87; speech reasoning 97.9%; conversational dynamics 95.6%; agentic performance 75.0%; arena Elo 1014; task success 90.7%; 0.41 s to first audio; $4.15 per hour of input audio", note: "Printed as Gemini 4 Live (High) on the Big Bench Audio subset.", sourceUrl: AA_S2S, reading: { board: "speech-to-speech", score:87, metrics: { speechReasoning:97.9, conversationalDynamics:95.6, agenticPerformance:75, arenaElo:1014, taskSuccess:90.7, timeToFirstAudio:0.41, costPerHour:4.15 } } },
  ],
  "gemini-live-duplex-1": [
    { label: "AA speech-to-speech index", value: "91; speech reasoning 98.3%; conversational dynamics 95.2%; arena Elo 1106; task success 94.7%; 0.58 s to first audio; $8.12 per hour of input audio", note: "Printed as Gemini Live Duplex 1 (Medium); 91 is the highest index printed on the board at read time.", sourceUrl: AA_S2S, reading: { board: "speech-to-speech", score:91, metrics: { speechReasoning:98.3, conversationalDynamics:95.2, arenaElo:1106, taskSuccess:94.7, timeToFirstAudio:0.58, costPerHour:8.12 } } },
  ],
  "gemini-live-1": [
    { label: "AA speech-to-speech index", value: "90; speech reasoning 96.9%; conversational dynamics 96.2%; arena Elo 1022; task success 95.8%; 0.55 s to first audio; $3.59 per hour of input audio", note: "Printed as Gemini Live 1 (High).", sourceUrl: AA_S2S, reading: { board: "speech-to-speech", score:90, metrics: { speechReasoning:96.9, conversationalDynamics:96.2, arenaElo:1022, taskSuccess:95.8, timeToFirstAudio:0.55, costPerHour:3.59 } } },
  ],
  "gpt-live-1-2": [
    { label: "AA speech-to-speech index", value: "88; speech reasoning 97.4%; conversational dynamics 93.8%; arena Elo 995; task success 91.3%; 1.40 s to first audio; $7.50 per hour of input audio", note: "Printed as GPT-Live-1.2 (Astra, high).", sourceUrl: AA_S2S, reading: { board: "speech-to-speech", score:88, metrics: { speechReasoning:97.4, conversationalDynamics:93.8, arenaElo:995, taskSuccess:91.3, timeToFirstAudio:1.4, costPerHour:7.5 } } },
  ],
  "muse-realtime-voice": [
    { label: "AA speech-to-speech index", value: "87; speech reasoning 98.4%; conversational dynamics 94.3%; arena Elo 1052; task success 82.7%; 0.88 s to first audio; $1.41 per hour of input audio", note: "Printed as Muse Realtime Voice.", sourceUrl: AA_S2S, reading: { board: "speech-to-speech", score:87, metrics: { speechReasoning:98.4, conversationalDynamics:94.3, arenaElo:1052, taskSuccess:82.7, timeToFirstAudio:0.88, costPerHour:1.41 } } },
  ],
  "muse-video-2": [
    { label: "AA text-to-video arena", value: "Elo 1260 ±13, rank 1 of 44; 6,090 samples; $4.80 per minute", note: "Printed as Muse Video 2 (720p) on AA-Video-T2V v2.1 (95% interval 1247 to 1273; Dec 2026).", sourceUrl: AA_T2V, reading: { board: "text-to-video", score:1260, interval:13, rank:1, of:44, metrics: { samples:6090, costPerMinuteUsd:4.8 } } },
  ],
  "chatgpt-images-2-6": [
    { label: "AA text-to-image arena", value: "Sunburst Elo 1266 ±13, rank 1; Flare Elo 1228 ±11, rank 2 to 4", note: "Printed as GPT Image 2.6 Sunburst (max) and GPT Image 2.6 Flare (max).", sourceUrl: AA_T2I },
  ],
  "grok-voice-transcribe-2": [
    { label: "AA speech-to-text (non-streaming)", value: "AA-WER 2.3% (lower is better); speed factor 177.6; $1.67 per 1,000 minutes", note: "Printed as Grok Voice Transcribe 2.0.", sourceUrl: AA_STT },
  ],
  "runway-gen-4-5": [
    { label: "AA text-to-video arena", value: "Elo 914 ±16, rank 31 to 34 (2026-12-11 read); 4,188 samples; $7.20 per minute", note: "Printed as Runway Gen-4.5 (720p). No longer listed on the text-to-video board at the 2026-12-20 read, so this reading is retained as historical and excluded from the current video board.", sourceUrl: AA_T2V },
  ],
  "meta-muse-voice-transcribe": [
    { label: "AA diarization index (speech-to-text)", value: "Word diarization error rate 8.6% (lower is better), rank 4 of 23; $3 per 1,000 minutes; it has no row in the main AA-WER table", note: "Printed as Muse Voice Transcribe.", sourceUrl: AA_STT },
  ],
  "mai-transcribe-2-5": [
    { label: "AA speech-to-text (non-streaming)", value: "AA-WER 1.95% (lower is better), 2nd of 76 models; speed factor 330.2; $1.67 per 1,000 minutes", note: "Printed as MAI-Transcribe-2.5.", sourceUrl: AA_STT },
  ],
  "voxtral-transcribe-3": [
    { label: "AA speech-to-text (non-streaming)", value: "Voxtral Small Transcribe 3: AA-WER 2.09%, speed factor 67.7, $4.00 per 1,000 minutes; Voxtral Mini Transcribe 3: AA-WER 2.22%, speed factor 76.5, $3.50 per 1,000 minutes", note: "Printed as Voxtral Small Transcribe 3 and Voxtral Mini Transcribe 3.", sourceUrl: AA_STT },
  ],
  "voxtral-transcribe-3-1": [
    { label: "AA speech-to-text (non-streaming)", value: "Voxtral Small Transcribe 3.1: AA-WER 1.96%, speed factor 47.6, $4.00 per 1,000 minutes; Voxtral Mini Transcribe 3.1: AA-WER 1.98%, speed factor 95.4, $3.50 per 1,000 minutes", note: "Printed as Voxtral Small Transcribe 3.1 and Voxtral Mini Transcribe 3.1.", sourceUrl: AA_STT },
  ],
  "voxtral-mini-tts-3-1": [
    { label: "AA Text-to-Speech (Speech Arena)", value: "Mistral Voxtral 3 TTS via Mistral: quality Elo 1212, $13 per 1M characters", note: "Printed as Mistral Voxtral 3 TTS via Mistral; AA's quality-for-price summary calls the representative endpoint Mistral Voxtral 3.1 TTS, and its model record lists the Voxtral 3 family release date of 2026-10-20 at the same $13 per 1M characters.", sourceUrl: "https://artificialanalysis.ai/text-to-speech/models/voxtral-3-tts" },
  ],
  // A decision model returns probabilities for fixed options, so the language-model tests do not apply.
  // Artificial Analysis scores it on its own Decision Index (35 decision models as of Dec 20, 2026), which is not part of Meridian.
  "microsoft-decision-1-1": [
    { label: "AA Decision Index", value: "68, rank 20 of 35 decision models; 123 ms and $140 per 1M tasks; Microsoft-Decision-1 scored 62", note: "Printed as Microsoft-Decision-1.1.", sourceUrl: AA_DECISION_MS, reading: { board: "decision-index", score:68, rank:20, of:35, metrics: { timePerTaskMs:123, costPerMillionTasksUsd:140 } } },
  ],
  "microsoft-decision-1": [
    { label: "AA Decision Index", value: "62, rank 27 of 35 decision models; 274 ms and $143 per 1M tasks", note: "Printed as Microsoft-Decision-1.", sourceUrl: AA_DECISION_MS1, reading: { board: "decision-index", score:62, rank:27, of:35, metrics: { timePerTaskMs:274, costPerMillionTasksUsd:143 } } },
  ],
  "jev-1-14": [
    { label: "AA Decision Index", value: "66, rank 24 of 35 decision models; 92 ms and $156 per 1M tasks", note: "Printed as Jev 1.14.", sourceUrl: AA_DECISION_JEV, reading: { board: "decision-index", score:66, rank:24, of:35, metrics: { timePerTaskMs:92, costPerMillionTasksUsd:156 } } },
  ],
  "gemini-decision-2": [
    { label: "AA Decision Index", value: "79, rank 3 of 35 decision models (Google says tied for the top spot); 123 ms and $341 per 1M tasks", note: "Printed as Gemini Decision 2.", sourceUrl: AA_DECISION_GD2, reading: { board: "decision-index", score:79, rank:3, of:35, metrics: { timePerTaskMs:123, costPerMillionTasksUsd:341 } } },
  ],
  "nemotron-3-5-decision": [
    { label: "AA Decision Index", value: "66, rank 23 of 35 decision models; 98 ms and $0 per 1M tasks (DeepInfra; $0.00 per 1M input tokens)", note: "Printed as Nemotron 3.5 Decision.", sourceUrl: AA_DECISION_NV, reading: { board: "decision-index", score:66, rank:23, of:35, metrics: { timePerTaskMs:98, costPerMillionTasksUsd:0 } } },
  ],
}
for (const [modelId, extras] of Object.entries(mediaExtras)) {
  independentRecords.push({
    modelId,
    evaluatedAs: extras[0].note.replace(/^Printed as /, "").replace(/.$/, ""),
    sourceUrl: extras[0].sourceUrl,
    values: {},
    extras,
  })
}

/**
 * Models the evaluator has no published result for. This is a defined state, not a gap:
 * it names the evaluator's pages that were searched and the day they were, and the weekly
 * refresh (scripts/refresh-independent.mjs) re-reads those pages. When a page starts showing
 * a result it says so, and the entry is replaced by a real row above. The completeness gate
 * accepts an entry only while `checkedAt` is within 30 days of the suite's retrieval date.
 */
export interface NotEvaluatedRecord {
  modelId: string
  evaluator: string
  /** The day the pages below were searched (YYYY-MM-DD). */
  checkedAt: string
  /** Evaluator pages that were searched. A /models/<slug> page is read for its Intelligence Index; any other page is searched for `names`. */
  checked: string[]
  /** How the model is written on the evaluator's pages. */
  names: string[]
  /** What was found, in one sentence. */
  note: string
}

const AA_MODEL_LIST = "https://artificialanalysis.ai/leaderboards/models"
export const notEvaluatedRecords: NotEvaluatedRecord[] = [
  { modelId: "gemini-titanium", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Gemini Titanium"], checked: ["https://artificialanalysis.ai/models/gemini-titanium", AA_MODEL_LIST], note: "The model-page slug returns 404 and neither the model list nor the leaderboard names Gemini Titanium; access is restricted to vetted Fairwind Beacon partners, so the evaluator has published no result for it." },
  { modelId: "deepseek-v4-1-flash-1214", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["DeepSeek V4.1 Flash 1214", "DeepSeek V4.1 Flash 1214 (Max)"], checked: ["https://artificialanalysis.ai/models/deepseek-v4-1-flash-1214", AA_MODEL_LIST], note: "The model-page slug returns 404 and the leaderboard lists DeepSeek V4.1 Flash 1017 but not 1214, so the evaluator has published no result for it yet." },
  { modelId: "nano-banana-3", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Nano Banana 3", "Gemini Nano Banana 3"], checked: [AA_T2I, "https://artificialanalysis.ai/models/gemini-nano-banana-3", AA_MODEL_LIST], note: "The text-to-image board still lists Nano Banana 2.1 and Nano Banana Pro but not Nano Banana 3, and both candidate model-page slugs return 404, so the evaluator has published no image-arena result for it." },
  { modelId: "gemini-4-live-translate", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Gemini 4 Live Translate"], checked: ["https://artificialanalysis.ai/models/gemini-4-live-translate", "https://artificialanalysis.ai/speech-translation", AA_S2S], note: "The evaluator has no page for it, its speech-translation path returns 404, and the speech-to-speech board lists Gemini 4 Live but not Live Translate, so the evaluator has published no result for it." },
  { modelId: "mai-code-2", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["MAI Code 2", "Microsoft MAI Code 2"], checked: ["https://artificialanalysis.ai/models/mai-code-2", "https://artificialanalysis.ai/models/microsoft-mai-code-2", AA_MODEL_LIST], note: "No Artificial Analysis page exists for MAI Code 2 and the model list names no Microsoft MAI model, so the evaluator has published no result for it." },
  { modelId: "gemini-3-8-flash", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Gemini 3.8 Flash (High)", "Gemini 3.8 Flash"], checked: ["https://artificialanalysis.ai/models/gemini-3-8-flash", AA_MODEL_LIST], note: "The v5.1 model page lists the Intelligence Index as N/A for every effort level and carries no FrontierPhysics result; the earlier v5.0.2 readings are not comparable with v5.1, so the evaluator has published no v5.1 result for it." },
  { modelId: "muse-ember", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Muse Ember (Max)", "Muse Ember"], checked: ["https://artificialanalysis.ai/models/muse-ember", AA_MODEL_LIST], note: "The v5.1 model page lists the Intelligence Index as N/A for both Max and Xhigh variants; the earlier v5.0.2 readings are not comparable with v5.1, so the evaluator has published no v5.1 result for it." },
  { modelId: "gemini-4-argon", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Gemini 4 Argon (High)", "Gemini 4 Argon (high)"], checked: ["https://artificialanalysis.ai/models/gemini-4-argon", AA_MODEL_LIST], note: "The v5.1 comparison page prints -- for the Intelligence Index, GDP.pdf v1.1 and FrontierPhysics on both Argon effort levels, so no complete v5.1 row exists; the seven readings the evaluator does print are carried as a partial row." },
  { modelId: "deepseek-v4-pro-0813", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["DeepSeek V4 Pro 0813 (Max)", "DeepSeek V4 Pro 0813 (max)"], checked: ["https://artificialanalysis.ai/models/deepseek-v4-pro", AA_MODEL_LIST], note: "The v5.1 comparison page prints -- for the Intelligence Index, GDP.pdf v1.1 and FrontierPhysics on the Max configuration, so no complete v5.1 row exists; the seven readings the evaluator does print are carried as a partial row." },
  { modelId: "nemotron-3-ultra", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Nemotron 3 Ultra"], checked: ["https://artificialanalysis.ai/models/nvidia-nemotron-3-ultra-550b-a55b", AA_MODEL_LIST], note: "The v5.1 comparison page prints -- for the Intelligence Index and FrontierPhysics, so no complete v5.1 row exists; the eight readings the evaluator does print are carried as a partial row." },
  { modelId: "mimo-v2-6-flash", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["MiMo-V2.6-Flash"], checked: ["https://artificialanalysis.ai/models/mimo-v2-6-flash", AA_MODEL_LIST], note: "The v5.1 comparison page prints -- for the Intelligence Index, GDP.pdf v1.1 and FrontierPhysics, so no complete v5.1 row exists; the seven readings the evaluator does print are carried as a partial row." },
  { modelId: "muse-spark-open", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Muse Spark Open (Xhigh)", "Muse Spark Open (xhigh)"], checked: ["https://artificialanalysis.ai/models/muse-spark-open", AA_MODEL_LIST], note: "The v5.1 comparison page prints -- for the Intelligence Index and FrontierPhysics, so no complete v5.1 row exists; the eight readings the evaluator does print are carried as a partial row." },
  { modelId: "minimax-m3-1-flash", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["MiniMax-M3.1-Flash"], checked: ["https://artificialanalysis.ai/models/minimax-m3-1-flash", AA_MODEL_LIST], note: "The v5.1 comparison page prints -- for the Intelligence Index, GDP.pdf v1.1 and FrontierPhysics, so no complete v5.1 row exists; the seven readings the evaluator does print are carried as a partial row." },
  { modelId: "sarvam-105b", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Sarvam 105B"], checked: ["https://artificialanalysis.ai/models/sarvam-105b"], note: "Its page lists the Intelligence Index as N/A. It carries only legacy evaluations (GPQA Diamond, HLE, CritPt, Terminal-Bench Hard, tau2-Bench, IFBench and AA-LCR), none of the nine Intelligence Index v5.1.1 tests." },
  { modelId: "qwen-3-8-2-4t-a95b", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Qwen3.8 2.4T"], checked: ["https://artificialanalysis.ai/models/qwen3-8-2-4t-a95b"], note: "Its v5.1 page lists the Intelligence Index as N/A and omits AutomationBench-AA, FrontierCode, GDP.pdf v1.1, FrontierPhysics and Terminal-Bench-Science. Four of the registry's ten readings exist (no index, no cost or time per task), below the seven-test floor, so no complete set of results exists." },
  { modelId: "mercury-3", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Mercury 3"], checked: ["https://artificialanalysis.ai/models/mercury-3", AA_MODEL_LIST], note: "There is no Mercury 3 page, and the model list shows only Mercury 2." },
  { modelId: "ripple-65b-preview", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Ripple"], checked: ["https://artificialanalysis.ai/models/ripple-65b-preview", AA_MODEL_LIST], note: "There is no page for it, and the model list does not name it." },
  { modelId: "glimpse", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Glimpse"], checked: ["https://artificialanalysis.ai/models/glimpse", AA_MODEL_LIST], note: "There is no page for it, and the model list does not name it." },
  { modelId: "qwen-3-8-omni-flash", evaluator: "Artificial Analysis", checkedAt: "2026-12-25", names: ["Qwen3.8 Omni"], checked: ["https://artificialanalysis.ai/models/qwen3-8-omni-flash", AA_MODEL_LIST], note: "There is no page for it, and the model list does not name it." },
]
