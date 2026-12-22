"use client"

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react"
import { LineChart } from "lucide-react"
import { usePrefersReducedMotion } from "@/components/analytics/count-up"
import type { AnalyticsPoint } from "@/lib/analytics-types"
import { formatCompact, formatCount, formatDay } from "@/lib/analytics-format"

/**
 * Hand-built SVG traffic chart. No chart library and no client-side data
 * package: the geometry is a few dozen lines of arithmetic, so the whole thing
 * stays tiny and renders on the server too.
 *
 * Motion: the two lines draw in with one custom ease, the area fades behind
 * them, and the hover readout rides a small spring. On enter it snaps to the
 * pointer and pops out of the data point; moving between days glides the
 * tooltip, its arrow, the hairline rule and both markers with one physical
 * spring that carries momentum and settles without a hard stop. A soft ripple
 * leaves the active point on every day change. Reduced motion drops the
 * spring and the ripple, keeping a short fade.
 */

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

const MARGIN = { top: 16, right: 12, bottom: 30, left: 44 }
const HEIGHT_DESKTOP = 300
const HEIGHT_MOBILE = 232
const MOBILE_BREAKPOINT = 520
const TOOLTIP_WIDTH = 192
const TOOLTIP_HEIGHT = 111
const TOOLTIP_ARROW_CLEARANCE = 12

// Underdamped enough to feel alive (about 10% overshoot), damped enough to
// settle in a little over a third of a second.
const SPRING_STIFFNESS = 260
const SPRING_DAMPING = 19
const SPRING_SUBSTEP = 1 / 120
const DOT_ENTER_SCALE = 0.35
const TOOLTIP_ENTER_SCALE = 0.84
const TOOLTIP_ENTER_LIFT = 10

interface Point {
  x: number
  y: number
}

interface ChartGeometry {
  width: number
  height: number
  left: number
  top: number
  right: number
  baseline: number
  viewPoints: Point[]
  visitorPoints: Point[]
  viewLine: string
  visitorLine: string
  viewArea: string
  ticks: { value: number; y: number; label: string }[]
  xLabels: { x: number; label: string; anchor: "start" | "middle" | "end" }[]
}

interface SpringChannel {
  value: number
  velocity: number
  target: number
}

interface HoverSpring {
  tipX: SpringChannel
  tipY: SpringChannel
  tipArrowX: SpringChannel
  ruleX: SpringChannel
  dotViewX: SpringChannel
  dotViewY: SpringChannel
  dotVisitorX: SpringChannel
  dotVisitorY: SpringChannel
  dotScale: SpringChannel
  tipScale: SpringChannel
  tipLift: SpringChannel
  raf: number
  last: number
}

function createChannel(value = 0): SpringChannel {
  return { value, velocity: 0, target: value }
}

function createHoverSpring(): HoverSpring {
  return {
    tipX: createChannel(),
    tipY: createChannel(),
    tipArrowX: createChannel(),
    ruleX: createChannel(),
    dotViewX: createChannel(),
    dotViewY: createChannel(),
    dotVisitorX: createChannel(),
    dotVisitorY: createChannel(),
    dotScale: createChannel(1),
    tipScale: createChannel(1),
    tipLift: createChannel(0),
    raf: 0,
    last: 0,
  }
}

function springChannels(state: HoverSpring): SpringChannel[] {
  return [
    state.tipX,
    state.tipY,
    state.tipArrowX,
    state.ruleX,
    state.dotViewX,
    state.dotViewY,
    state.dotVisitorX,
    state.dotVisitorY,
    state.dotScale,
    state.tipScale,
    state.tipLift,
  ]
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

const INTERVALS = 4

/** Divide the axis into four equal steps of 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 or 10 times a power of ten. */
function niceStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 1) return 1
  const exponent = Math.floor(Math.log10(raw))
  const fraction = raw / 10 ** exponent
  // Whole counts only below 10 so a tick never prints a rounded decimal.
  const choices = exponent === 0 ? [1, 2, 3, 4, 5, 6, 8, 10] : [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  const nice = choices.find((choice) => fraction <= choice) ?? 10
  return nice * 10 ** exponent
}

/**
 * Monotone cubic interpolation (Fritsch-Carlson). The line passes through
 * every daily value and never overshoots between days, so a quiet stretch
 * cannot bulge above its neighbours.
 */
function smoothPath(points: Point[]): string {
  const count = points.length
  if (count === 0) return ""
  if (count === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`

  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < count - 1; i += 1) {
    dx[i] = points[i + 1].x - points[i].x
    slope[i] = dx[i] === 0 ? 0 : (points[i + 1].y - points[i].y) / dx[i]
  }

  const tangent = new Array<number>(count).fill(0)
  tangent[0] = slope[0]
  tangent[count - 1] = slope[count - 2]
  for (let i = 1; i < count - 1; i += 1) {
    if (slope[i - 1] * slope[i] <= 0) {
      tangent[i] = 0
    } else {
      const w1 = 2 * dx[i] + dx[i - 1]
      const w2 = dx[i] + 2 * dx[i - 1]
      tangent[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i])
    }
  }

  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`
  for (let i = 0; i < count - 1; i += 1) {
    const c1x = points[i].x + dx[i] / 3
    const c1y = points[i].y + (tangent[i] * dx[i]) / 3
    const c2x = points[i + 1].x - dx[i] / 3
    const c2y = points[i + 1].y - (tangent[i + 1] * dx[i]) / 3
    path += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`
  }
  return path
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width))
    measure()
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure)
      return () => window.removeEventListener("resize", measure)
    }
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width
      if (typeof next === "number") setWidth(Math.floor(next))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return { ref, width }
}

function buildGeometry(series: AnalyticsPoint[], width: number): ChartGeometry | null {
  if (width <= 0 || series.length === 0) return null

  const height = width < MOBILE_BREAKPOINT ? HEIGHT_MOBILE : HEIGHT_DESKTOP
  const left = MARGIN.left
  const right = width - MARGIN.right
  const plotWidth = Math.max(1, right - left)
  const top = MARGIN.top
  const baseline = height - MARGIN.bottom
  const plotHeight = baseline - top

  let maxValue = 0
  for (const point of series) {
    if (point.pageviews > maxValue) maxValue = point.pageviews
    if (point.visitors > maxValue) maxValue = point.visitors
  }
  const step = niceStep(maxValue > 0 ? maxValue / INTERVALS : 1)
  const yMax = step * INTERVALS

  const xAt = (index: number) =>
    series.length === 1 ? left + plotWidth / 2 : left + (index / (series.length - 1)) * plotWidth
  const yAt = (value: number) =>
    baseline - (clamp(value, 0, yMax) / yMax) * plotHeight

  const viewPoints = series.map((point, index) => ({ x: xAt(index), y: yAt(point.pageviews) }))
  const visitorPoints = series.map((point, index) => ({ x: xAt(index), y: yAt(point.visitors) }))
  const viewLine = smoothPath(viewPoints)
  const visitorLine = smoothPath(visitorPoints)
  const viewArea = `${viewLine} L ${xAt(series.length - 1).toFixed(2)} ${baseline.toFixed(2)} L ${xAt(0).toFixed(2)} ${baseline.toFixed(2)} Z`

  const ticks = Array.from({ length: INTERVALS + 1 }, (_, index) => {
    const value = step * index
    return { value, y: yAt(value), label: formatCompact(value) }
  })

  const labelCount =
    series.length <= 1
      ? 1
      : width >= 420 && series.length <= 7
        ? series.length
        : width < MOBILE_BREAKPOINT
          ? 3
          : 5
  const labels = Math.min(labelCount, series.length)
  const labelIndices = new Set<number>()
  for (let i = 0; i < labels; i += 1) {
    labelIndices.add(labels === 1 ? 0 : Math.round((i * (series.length - 1)) / (labels - 1)))
  }
  const xLabels = [...labelIndices].map((index) => ({
    x: xAt(index),
    label: formatDay(series[index].date),
    anchor: (index === 0 ? "start" : index === series.length - 1 ? "end" : "middle") as
      | "start"
      | "middle"
      | "end",
  }))

  return {
    width,
    height,
    left,
    top,
    right,
    baseline,
    viewPoints,
    visitorPoints,
    viewLine,
    visitorLine,
    viewArea,
    ticks,
    xLabels,
  }
}

export default function TrafficChart({ series }: { series: AnalyticsPoint[] }) {
  const { ref, width } = useElementWidth<HTMLDivElement>()
  const reduceMotion = usePrefersReducedMotion()
  const [hover, setHover] = useState<number | null>(null)
  const [lastHover, setLastHover] = useState(Math.max(0, series.length - 1))
  const hoverRef = useRef<number | null>(null)
  const wasVisibleRef = useRef(false)
  const visible = hover !== null

  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const tooltipInnerRef = useRef<HTMLDivElement | null>(null)
  const tooltipArrowRef = useRef<HTMLDivElement | null>(null)
  const ruleRef = useRef<SVGLineElement | null>(null)
  const viewDotRef = useRef<SVGGElement | null>(null)
  const visitorDotRef = useRef<SVGGElement | null>(null)

  const springRef = useRef<HoverSpring | null>(null)
  const getSpring = useCallback(() => {
    if (!springRef.current) springRef.current = createHoverSpring()
    return springRef.current
  }, [])

  const showAt = useCallback((index: number | null) => {
    if (hoverRef.current === index) return
    hoverRef.current = index
    if (index !== null) setLastHover(index)
    setHover(index)
  }, [])

  const geometry = useMemo(() => buildGeometry(series, width), [series, width])

  const shownIndex = clamp(hover ?? lastHover, 0, series.length - 1)
  const shown = series[shownIndex]
  const shownView = geometry?.viewPoints[shownIndex]
  const shownVisitor = geometry?.visitorPoints[shownIndex]
  const shownVisible = visible && Boolean(geometry)

  let tooltipX = 0
  let tooltipY = 0
  let tooltipArrowX = TOOLTIP_WIDTH / 2
  let tooltipOrigin = "50% 100%"
  let tooltipPlacement: "above" | "below" = "above"
  if (geometry && shownView && shownVisitor) {
    tooltipX = clamp(shownView.x - TOOLTIP_WIDTH / 2, 6, Math.max(6, geometry.width - TOOLTIP_WIDTH - 6))
    const anchorY = Math.min(shownView.y, shownVisitor.y)
    const placedAbove = anchorY >= TOOLTIP_HEIGHT + 28
    const rawTop = placedAbove
      ? anchorY - TOOLTIP_HEIGHT - TOOLTIP_ARROW_CLEARANCE
      : anchorY + TOOLTIP_ARROW_CLEARANCE + 4
    tooltipY = clamp(rawTop, 6, Math.max(6, geometry.height - TOOLTIP_HEIGHT - 6))
    tooltipPlacement = placedAbove ? "above" : "below"
    // Grow out of the edge nearest the data point; the arrow always points at
    // the day even when the card is clamped at the chart edge.
    tooltipOrigin = placedAbove ? "50% 100%" : "50% 0%"
    tooltipArrowX = clamp(shownView.x - tooltipX, 16, TOOLTIP_WIDTH - 16)
  }

  const applySpring = useCallback(() => {
    const state = springRef.current
    if (!state) return
    if (tooltipRef.current) {
      tooltipRef.current.style.transform = `translate3d(${state.tipX.value.toFixed(2)}px, ${state.tipY.value.toFixed(2)}px, 0)`
    }
    if (tooltipInnerRef.current) {
      tooltipInnerRef.current.style.transform = `translateY(${state.tipLift.value.toFixed(2)}px) scale(${state.tipScale.value.toFixed(3)})`
    }
    if (tooltipArrowRef.current) {
      tooltipArrowRef.current.style.transform = `translate3d(${state.tipArrowX.value.toFixed(2)}px, 0, 0) translateX(-50%) rotate(45deg)`
    }
    ruleRef.current?.setAttribute("transform", `translate(${state.ruleX.value.toFixed(2)} 0)`)
    const scale = Math.max(0.01, state.dotScale.value).toFixed(3)
    visitorDotRef.current?.setAttribute(
      "transform",
      `translate(${state.dotVisitorX.value.toFixed(2)} ${state.dotVisitorY.value.toFixed(2)}) scale(${scale})`
    )
    viewDotRef.current?.setAttribute(
      "transform",
      `translate(${state.dotViewX.value.toFixed(2)} ${state.dotViewY.value.toFixed(2)}) scale(${scale})`
    )
  }, [])

  const startSpring = useCallback(() => {
    const initial = getSpring()
    if (initial.raf !== 0) return

    const tick = (now: number) => {
      const state = springRef.current
      if (!state) return
      const dt =
        state.last > 0 ? Math.min(0.032, Math.max(0.001, (now - state.last) / 1000)) : 1 / 60
      state.last = now
      const channels = springChannels(state)
      const steps = Math.max(1, Math.ceil(dt / SPRING_SUBSTEP))
      const step = dt / steps
      for (let i = 0; i < steps; i += 1) {
        for (const channel of channels) {
          const force =
            -SPRING_STIFFNESS * (channel.value - channel.target) -
            SPRING_DAMPING * channel.velocity
          channel.velocity += force * step
          channel.value += channel.velocity * step
        }
      }
      applySpring()
      const moving = channels.some(
        (channel) =>
          Math.abs(channel.value - channel.target) > 0.08 || Math.abs(channel.velocity) > 2
      )
      if (moving) {
        state.raf = requestAnimationFrame(tick)
      } else {
        for (const channel of channels) {
          channel.value = channel.target
          channel.velocity = 0
        }
        applySpring()
        state.raf = 0
        state.last = 0
      }
    }

    initial.raf = requestAnimationFrame(tick)
  }, [applySpring, getSpring])

  useEffect(() => {
    return () => {
      const state = springRef.current
      if (state?.raf) cancelAnimationFrame(state.raf)
    }
  }, [])

  useIsomorphicLayoutEffect(() => {
    const state = getSpring()
    if (!visible || !shownView || !shownVisitor) {
      wasVisibleRef.current = false
      if (state.raf) {
        cancelAnimationFrame(state.raf)
        state.raf = 0
        state.last = 0
      }
      return
    }

    const entering = !wasVisibleRef.current
    wasVisibleRef.current = true
    const targets: Array<[SpringChannel, number]> = [
      [state.tipX, tooltipX],
      [state.tipY, tooltipY],
      [state.tipArrowX, tooltipArrowX],
      [state.ruleX, shownView.x],
      [state.dotViewX, shownView.x],
      [state.dotViewY, shownView.y],
      [state.dotVisitorX, shownVisitor.x],
      [state.dotVisitorY, shownVisitor.y],
      [state.dotScale, 1],
      [state.tipScale, 1],
      [state.tipLift, 0],
    ]
    for (const [channel, target] of targets) channel.target = target

    if (entering || reduceMotion) {
      if (state.raf) {
        cancelAnimationFrame(state.raf)
        state.raf = 0
        state.last = 0
      }
      for (const [channel, target] of targets) {
        channel.value = target
        channel.velocity = 0
      }
      if (entering && !reduceMotion) {
        state.dotScale.value = DOT_ENTER_SCALE
        state.tipScale.value = TOOLTIP_ENTER_SCALE
        state.tipLift.value = TOOLTIP_ENTER_LIFT
        applySpring()
        startSpring()
        return
      }
      applySpring()
      return
    }

    startSpring()
  }, [
    visible,
    reduceMotion,
    tooltipX,
    tooltipY,
    tooltipArrowX,
    shownView,
    shownVisitor,
    applySpring,
    startSpring,
  ])

  const dayIndexFromPointer = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (series.length === 0) return null
      const rect = event.currentTarget.getBoundingClientRect()
      const x = event.clientX - rect.left
      const ratio = (x - MARGIN.left) / Math.max(1, rect.width - MARGIN.left - MARGIN.right)
      return clamp(Math.round(ratio * (series.length - 1)), 0, series.length - 1)
    },
    [series.length]
  )

  if (series.length === 0 || series.every((point) => point.pageviews === 0 && point.visitors === 0)) {
    return (
      <div className="flex h-[232px] flex-col items-center justify-center px-4 text-center sm:h-[300px]">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[color:var(--panel-rule-strong)] bg-[var(--tile)] text-[color:var(--panel-muted)]">
          <LineChart size={16} aria-hidden="true" />
        </span>
        <p className="mt-3 text-body font-medium text-[color:var(--panel-fg)]">No traffic in this window</p>
        <p className="mt-1 max-w-xs text-small leading-5 text-[color:var(--panel-muted)]">
          Nothing was viewed on these days. A longer range will show the wider trend.
        </p>
      </div>
    )
  }

  const firstDay = formatDay(series[0].date, "long")
  const lastDay = formatDay(series[series.length - 1].date, "long")

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = hoverRef.current
    let next: number | null = null
    if (event.key === "ArrowLeft") next = clamp((current ?? series.length) - 1, 0, series.length - 1)
    else if (event.key === "ArrowRight") next = clamp((current ?? -1) + 1, 0, series.length - 1)
    else if (event.key === "Home") next = 0
    else if (event.key === "End") next = series.length - 1
    else if (event.key === "Escape") {
      showAt(null)
      return
    } else {
      return
    }
    event.preventDefault()
    showAt(next)
  }

  return (
    <div
      ref={ref}
      role="group"
      tabIndex={0}
      aria-label={`Daily traffic from ${firstDay} to ${lastDay}. Use the left and right arrow keys to inspect a day.`}
      className="relative mt-5 h-[232px] w-full touch-pan-y rounded-lg outline-offset-4 sm:h-[300px]"
      onPointerMove={(event) => {
        const index = dayIndexFromPointer(event)
        if (index !== null) showAt(index)
      }}
      onPointerDown={(event) => {
        const index = dayIndexFromPointer(event)
        if (index !== null) showAt(index)
      }}
      onPointerLeave={() => showAt(null)}
      onPointerCancel={() => showAt(null)}
      onFocus={(event) => {
        if (event.target === event.currentTarget && hoverRef.current === null) {
          showAt(series.length - 1)
        }
      }}
      onBlur={() => showAt(null)}
      onKeyDown={handleKeyDown}
    >
      {geometry ? (
        <svg
          width={geometry.width}
          height={geometry.height}
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          className="block overflow-visible"
          aria-hidden="true"
        >
          {/* Grid and axes */}
          <g>
            {geometry.ticks.map((tick) => (
              <g key={tick.value}>
                <line
                  x1={geometry.left}
                  x2={geometry.right}
                  y1={tick.y}
                  y2={tick.y}
                  stroke="var(--panel-rule)"
                  strokeWidth={1}
                  strokeDasharray={tick.value === 0 ? undefined : "2 5"}
                />
                <text
                  x={geometry.left - 10}
                  y={tick.y}
                  dy="0.32em"
                  textAnchor="end"
                  fill="var(--panel-muted)"
                  fontSize={12}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {tick.label}
                </text>
              </g>
            ))}
            {geometry.xLabels.map((label, index) => (
              <text
                key={`${label.label}-${index}`}
                x={label.x}
                y={geometry.height - 8}
                textAnchor={label.anchor}
                fill="var(--panel-muted)"
                fontSize={12}
              >
                {label.label}
              </text>
            ))}
          </g>

          <path
            d={geometry.viewArea}
            className="analytics-area"
            fill="rgb(var(--panel-accent-rgb))"
            fillOpacity={0.11}
          />

          <path
            d={geometry.visitorLine}
            pathLength={1}
            className="analytics-line analytics-line-delay"
            fill="none"
            stroke="var(--panel-fg)"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={geometry.viewLine}
            pathLength={1}
            className="analytics-line"
            fill="none"
            stroke="rgb(var(--panel-accent-rgb))"
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <g className="analytics-end-dot">
            <circle
              cx={geometry.visitorPoints[geometry.visitorPoints.length - 1].x}
              cy={geometry.visitorPoints[geometry.visitorPoints.length - 1].y}
              r={3}
              fill="var(--panel-fg)"
              stroke="var(--panel-bg)"
              strokeWidth={2}
            />
            <circle
              cx={geometry.viewPoints[geometry.viewPoints.length - 1].x}
              cy={geometry.viewPoints[geometry.viewPoints.length - 1].y}
              r={3.5}
              fill="rgb(var(--panel-accent-rgb))"
              stroke="var(--panel-bg)"
              strokeWidth={2}
            />
          </g>

          {shownView && shownVisitor ? (
            <g
              aria-hidden="true"
              style={{
                opacity: visible ? 1 : 0,
                transition: `opacity ${visible ? 150 : 120}ms cubic-bezier(0.22, 1, 0.36, 1)`,
              }}
            >
              <line
                ref={ruleRef}
                x1={0}
                x2={0}
                y1={geometry.top}
                y2={geometry.baseline}
                stroke="var(--panel-muted)"
                strokeWidth={1}
                strokeDasharray="2 4"
                opacity={0.65}
              />
              <g ref={visitorDotRef}>
                <circle
                  cx={0}
                  cy={0}
                  r={4}
                  fill="var(--panel-fg)"
                  stroke="var(--panel-bg)"
                  strokeWidth={2}
                />
              </g>
              <g ref={viewDotRef}>
                <circle
                  key={`ripple-${shownIndex}-${visible ? "in" : "out"}`}
                  className="analytics-ripple"
                  cx={0}
                  cy={0}
                  r={9}
                  fill="none"
                  stroke="rgb(var(--panel-accent-rgb))"
                  strokeWidth={1.5}
                />
                <circle cx={0} cy={0} r={12} fill="rgb(var(--panel-accent-rgb))" opacity={0.12} />
                <circle
                  cx={0}
                  cy={0}
                  r={4.5}
                  fill="rgb(var(--panel-accent-rgb))"
                  stroke="var(--panel-bg)"
                  strokeWidth={2}
                />
              </g>
            </g>
          ) : null}
        </svg>
      ) : null}

      {/* Floating readout: outer layer is spring-driven position; inner card
          carries the entry pop and the short opacity fade. */}
      <div
        ref={tooltipRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-10"
        style={{ width: TOOLTIP_WIDTH, willChange: "transform" }}
      >
        <div
          ref={tooltipInnerRef}
          className="analytics-tip relative rounded-xl px-4 py-2.5"
          style={{
            opacity: shownVisible ? 1 : 0,
            transformOrigin: tooltipOrigin,
            willChange: "transform",
            transition: shownVisible
              ? "opacity 150ms cubic-bezier(0.22, 1, 0.36, 1)"
              : "opacity 120ms cubic-bezier(0.4, 0, 1, 1)",
          }}
        >
          <div
            ref={tooltipArrowRef}
            aria-hidden="true"
            className={
              tooltipPlacement === "above"
                ? "analytics-tip-arrow analytics-tip-arrow-down"
                : "analytics-tip-arrow analytics-tip-arrow-up"
            }
          />
          {shown ? (
            <>
              <p className="font-mono text-caption uppercase tracking-wide text-fg-muted">
                {formatDay(shown.date)} · UTC
              </p>
              <dl className="rule-t mt-2 space-y-1.5 pt-2">
                <div className="flex items-center justify-between gap-4">
                  <dt className="inline-flex items-center gap-2 text-small text-fg">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full bg-accent"
                    />
                    Page views
                  </dt>
                  <dd className="text-small font-semibold tabular-nums text-fg-strong">
                    {formatCount(shown.pageviews)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="inline-flex items-center gap-2 text-small text-fg">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full bg-fg-strong"
                    />
                    Visitors
                  </dt>
                  <dd className="text-small font-semibold tabular-nums text-fg-strong">
                    {formatCount(shown.visitors)}
                  </dd>
                </div>
              </dl>
            </>
          ) : null}
        </div>
      </div>

      {/* The same numbers in a real table for screen readers and text readers. */}
      <table className="sr-only">
        <caption>Daily traffic</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Page views</th>
            <th scope="col">Visitors</th>
          </tr>
        </thead>
        <tbody>
          {series.map((point) => (
            <tr key={point.date}>
              <th scope="row">{formatDay(point.date, "long")}</th>
              <td>{formatCount(point.pageviews)}</td>
              <td>{formatCount(point.visitors)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
