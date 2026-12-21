"use client"

import { useRef, type KeyboardEvent } from "react"
import { ANALYTICS_RANGES, type AnalyticsRange } from "@/lib/analytics-types"
import { cn } from "@/lib/utils"

const LABELS: Record<AnalyticsRange, string> = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
}

/**
 * Three-way time range control. The active pill slides on one compositor
 * transform; the radio group handles arrow keys, Home and End like a native
 * segmented control.
 */
export default function RangeSwitcher({
  value,
  onChange,
}: {
  value: AnalyticsRange
  onChange: (range: AnalyticsRange) => void
}) {
  const refs = useRef<Record<AnalyticsRange, HTMLButtonElement | null>>({
    "7d": null,
    "30d": null,
    "90d": null,
  })
  const activeIndex = ANALYTICS_RANGES.indexOf(value)

  const select = (next: AnalyticsRange) => {
    if (next !== value) onChange(next)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const { key } = event
    let nextIndex: number | null = null
    if (key === "ArrowRight" || key === "ArrowDown") {
      nextIndex = (activeIndex + 1) % ANALYTICS_RANGES.length
    } else if (key === "ArrowLeft" || key === "ArrowUp") {
      nextIndex = (activeIndex - 1 + ANALYTICS_RANGES.length) % ANALYTICS_RANGES.length
    } else if (key === "Home") {
      nextIndex = 0
    } else if (key === "End") {
      nextIndex = ANALYTICS_RANGES.length - 1
    }
    if (nextIndex === null) return
    event.preventDefault()
    const next = ANALYTICS_RANGES[nextIndex]
    refs.current[next]?.focus()
    select(next)
  }

  return (
    <div
      role="radiogroup"
      aria-label="Time range"
      className="analytics-range relative grid w-full grid-cols-3 rounded-full p-1 sm:w-auto"
    >
      <span
        aria-hidden="true"
        className="analytics-range-thumb pointer-events-none absolute inset-y-1 left-1 rounded-full border shadow-sm transition-transform duration-300 ease-settle"
        style={{
          width: "calc((100% - 0.5rem) / 3)",
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />
      {ANALYTICS_RANGES.map((range) => {
        const active = range === value
        return (
          <button
            key={range}
            ref={(node) => {
              refs.current[range] = node
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => select(range)}
            onKeyDown={handleKeyDown}
            className={cn(
              "analytics-range-option relative z-10 cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-small font-medium transition-colors duration-200 ease-settle"
            )}
          >
            {LABELS[range]}
          </button>
        )
      })}
    </div>
  )
}
