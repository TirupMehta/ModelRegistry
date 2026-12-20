import type { Metadata } from "next"
import Link from "next/link"
import Header from "@/components/header"
import { datasetRevision } from "@/data/revision"
import { safeJsonLd } from "@/lib/utils"
import { SITE, breadcrumbList, faqPage } from "@/lib/seo"
import { bestSlug, buildBestAnswers } from "@/lib/best"
import { INDEPENDENT_EVALUATOR, buildIndependentBoards } from "@/lib/independent"
import { buildSpecialistBoards, specialistLeadValue } from "@/lib/specialist"
import { modelsData } from "@/data/models"
import ModelPicker, { type PickerModel, type PickerTest } from "@/components/model-picker"
import RankingsSwitcher from "@/components/rankings-switcher"
import { ArrowLeft, ArrowUpRight } from "lucide-react"
import { Disclosure, PageHeader } from "@/components/ui"
import { withShare } from "@/lib/share"

// The board is computed from the in-repo dataset at build time. It never needs
// a time-based revalidation, so leaving ISR off keeps writes and reads flat.
export const revalidate = false

export const metadata: Metadata = withShare({
  title: "Best AI model by task: coding, science, price, context",
  description:
    "Which AI model leads each test right now, from independent results run on the same tasks for every model, with the score, the size of the field, the runners-up and which models are statistically tied.",
  alternates: { canonical: `${SITE}/best` },
  openGraph: {
    title: "Best AI model by task",
    description:
      "The highest independent score on each named test among current models, with the field size, the runners-up and the ties.",
    url: `${SITE}/best`,
    siteName: "ModelRegistry",
    type: "article",
  },
}, { page: "/best" }, "/best")

/** Short names for the jump chips; the full question stays as the section heading. */
const SHORT_LABEL: Record<string, string> = {
  intelligenceIndex: "Overall",
  arenaText: "Chat preference",
  frontierCode: "Coding",
  terminalBench41: "Terminal work",
  hleDiamond: "Expert questions",
  automationBench: "Business automation",
  omniscience: "Reliability",
  frontierPhysics: "Physics",
  terminalBenchScience: "Science workflows",
  aaBriefcase: "Long deliverables",
  gdpPdf: "Long documents",
  value: "Best value",
  price: "Cheapest",
  context: "Longest context",
}

export default function BestPage() {
  const answers = buildBestAnswers()
  const boards = buildIndependentBoards(modelsData)
  const TASK_NAME: Record<string, string> = {
    intelligenceIndex: "Anything (overall score)",
    frontierCode: "Writing and fixing code",
    terminalBench41: "Agentic command-line work",
    hleDiamond: "Hard expert questions",
    automationBench: "Automating business workflows",
    omniscience: "Factual reliability",
    frontierPhysics: "Research-level physics",
    terminalBenchScience: "Scientific workflows",
    aaBriefcase: "Long business deliverables",
    gdpPdf: "Long professional documents",
    arenaText: "Everyday chat (human preference)",
  }
  const pickerTests: PickerTest[] = boards
    .filter((board) => TASK_NAME[board.info.key])
    .map((board) => ({
      key: board.info.key,
      label: board.test,
      task: TASK_NAME[board.info.key],
      unit: board.info.unit,
    }))
  const pickerModels = new Map<string, PickerModel>()
  for (const board of boards) {
    for (const entry of board.entries) {
      const row = pickerModels.get(entry.model.id) ?? {
        id: entry.model.id,
        name: entry.model.name,
        lab: entry.model.companyName,
        open: entry.model.openWeights,
        cost: typeof entry.record.costPerTask === "number" ? entry.record.costPerTask : null,
        scores: {},
      }
      row.scores[board.info.key] = entry.value
      pickerModels.set(entry.model.id, row)
    }
  }

  const faq = [
    ...answers.map((answer) => ({
      q: `${answer.question.replace(/^Best AI model for /, "What is the best AI model for ").replace(/^Cheapest AI model by /, "What is the cheapest AI model by ").replace(/^Longest context window$/, "Which AI model has the longest context window")}?`,
      a: `${answer.answer} ${answer.caveat}`,
    })),
    {
      q: "What is the best AI model overall?",
      a: `${answers[0]?.answer ?? ""} No model leads every test, so check the task closest to your own work: the leaders differ by task, and the cheapest strong option is not the highest scorer. Dataset revision ${datasetRevision.datasetVersion}.`,
    },
  ]

  return (
    <main id="content" tabIndex={-1} className="relative min-h-screen focus:outline-none">
      <Header />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqPage(faq)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbList([
              { name: "Ledger", path: "/" },
              { name: "Best by task", path: "/best" },
            ]),
          ),
        }}
      />

      <section className="page">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2.5 mb-7 text-small font-sans leading-relaxed text-fg-muted"
        >
          <Link
            href="/"
            className="inline-flex items-center gap-1 hover:text-accent-ink transition-colors duration-150"
          >
            <ArrowLeft size={13} />
            <span>Ledger</span>
          </Link>
          <span>/</span>
          <span className="font-medium text-accent-ink">Best by task</span>
        </nav>

        <RankingsSwitcher current="/best" />

        <PageHeader title="Which AI model is best for what?" lead="Pick a job and get the leader, from independent test results." className="mb-6" />

        <ModelPicker tests={pickerTests} models={[...pickerModels.values()]} />

        <nav aria-label="Jump to a question" className="mb-10 flex flex-wrap gap-2">
          {answers.map((answer) => (
            <a
              key={answer.id}
              href={`#${answer.id.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}
              className="inline-flex min-h-9 items-center rounded-full border border-black/10 px-3 text-small font-sans text-fg-muted transition-colors hover:text-fg-strong dark:border-white/15"
            >
              {SHORT_LABEL[answer.id.replace("independent::", "")] ?? answer.question}
            </a>
          ))}
        </nav>

        <Disclosure summary="How these answers are chosen" className="mb-10">
          <div className="space-y-2">
            <p>
              Each answer is the highest score on one named test, among current models that all took that test, run by one
              independent evaluator with the same tasks and harness. No laboratory chose the test or the settings. Where the number
              of tasks is small enough that a lead could be noise, the page says which models cannot be separated from the leader.
            </p>
            <p className="text-fg-muted">
              Scores are from Artificial Analysis, read {INDEPENDENT_EVALUATOR.retrievedAt}, and are not reproduced by ModelRegistry.
              Dataset revision {datasetRevision.datasetVersion}. Superseded models are excluded: you cannot choose them today.{" "}
              <Link href="/score" className="text-accent-ink underline-offset-4 hover:underline">
                Full per-test tables and the cross-test standing
              </Link>
              .
            </p>
          </div>
        </Disclosure>

        <div className="space-y-4">
          {answers.map((answer) => (
            <article
              key={answer.id}
              id={answer.id.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}
              className="tile scroll-mt-24 p-5 sm:p-6"
            >
              <h2 className="mb-1.5 font-display text-heading font-semibold tracking-tight text-fg-strong">
                {answer.question}
              </h2>
              <p className="mb-4 max-w-2xl text-body leading-6 text-fg">
                {answer.answer}
              </p>

              <ol className="mb-3 rule-t">
                {answer.entries.map((entry) => (
                  <li key={entry.model.id}>
                    <Link
                      href={`/models/${entry.model.id}`}
                      className="group flex items-baseline gap-3 border-b border-black/10 py-2.5 dark:border-white/[0.08]"
                    >
                      <span className="w-5 shrink-0 text-small font-sans tabular-nums text-fg-muted">
                        {entry.rank}
                      </span>
                      <span className="text-body font-medium tracking-tight text-fg-strong group-hover:text-accent-ink transition-colors">
                        {entry.model.name}
                      </span>
                      <span className="hidden sm:inline text-small font-sans text-fg-muted">
                        {entry.model.companyName}
                      </span>
                      <span className="ml-auto text-body font-sans font-semibold tabular-nums text-fg-strong">
                        {entry.value}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>

              {answer.openLeader && (
                <p className="mb-2 text-small leading-6 text-fg">
                  Best open-weights result on this test:{" "}
                  <Link
                    href={`/models/${answer.openLeader.model.id}`}
                    className="text-accent-ink hover:underline underline-offset-2"
                  >
                    {answer.openLeader.model.name}
                  </Link>{" "}
                  ({answer.openLeader.value}, rank {answer.openLeader.rank} of {answer.field}).
                </p>
              )}

              <p className="max-w-2xl text-small leading-6 text-fg-muted">
                {answer.caveat}{" "}
                <Link
                  href={answer.href}
                  className="inline-flex items-center gap-0.5 text-accent-ink hover:underline underline-offset-2"
                >
                  Full table
                  <ArrowUpRight size={11} aria-hidden="true" />
                </Link>{" "}
                <Link href={`/best/${bestSlug(answer.id)}`} className="text-accent-ink underline-offset-4 hover:underline">
                  Open this answer
                </Link>
              </p>
            </article>
          ))}
        </div>

        <section id="specialist-boards" className="mt-12 scroll-mt-24">
          <h2 className="mb-2 font-display text-heading font-semibold tracking-tight text-fg-strong">
            Specialist boards: voice, video and decision models
          </h2>
          <p className="mb-4 max-w-2xl text-body leading-6 text-fg">
            Models that do not answer in prose have their own evaluator boards. Each ranks current models on one
            published score, copied as printed with the evaluator&apos;s own place and metrics.
          </p>
          <ul className="grid gap-3 sm:grid-cols-3">
            {buildSpecialistBoards().map((board) => {
              const leader = board.entries[0]
              return (
                <li key={board.id}>
                  <Link
                    href={board.path}
                    className="tile-link flex h-full flex-col justify-between gap-3 px-4 py-3.5 text-body"
                  >
                    <span>
                      <span className="block text-small text-fg-muted">{board.kicker}</span>
                      <span className="mt-1 block text-title font-semibold tracking-tight text-fg-strong">
                        {board.shortTitle}
                      </span>
                    </span>
                    <span className="flex items-baseline justify-between gap-2 text-small text-fg-muted">
                      <span className="min-w-0 truncate">{leader ? leader.model.name : "No reading yet"}</span>
                      <span className="shrink-0 tabular-nums text-fg-strong">{specialistLeadValue(board)}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="mt-12">
          <h2 className="text-title font-display font-semibold tracking-tight text-fg-strong mb-2">
            What is the best AI model overall?
          </h2>
          <p className="max-w-2xl text-body leading-7 text-fg">
            {answers[0]?.entries[0] ? `${answers[0].entries[0].model.name} has the highest overall score here, ` : ""}
            but no model leads every test, and the highest scorer is rarely the best value. The leaders
            above differ by task, and the cost table shows what each point costs. Pick the task
            closest to your work, then check the{" "}
            <Link href="/compare" className="text-accent-ink hover:underline underline-offset-2">
              head-to-head comparison
            </Link>{" "}
            of the two or three models you are weighing.
          </p>
        </section>
      </section>
    </main>
  )
}
