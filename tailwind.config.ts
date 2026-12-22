import type { Config } from "tailwindcss"
import plugin from "tailwindcss/plugin"

const config: Config = {
  darkMode: ["class"],
  // Touch devices emulate :hover on tap and leave it stuck - the classic
  // "tapped it and it stayed highlighted" micro-glitch. Gating hover at the
  // variant level means touch UIs only ever show :active press states.
  future: {
    hoverOnlyWhenSupported: true,
  },
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        accent: "rgb(var(--accent-rgb) / <alpha-value>)",
        "accent-ink": "rgb(var(--accent-ink-rgb) / <alpha-value>)",
        good: "rgb(var(--good-rgb) / <alpha-value>)",
        // Three text colours, all at least 4.5:1 on the page background.
        "fg-strong": "var(--text-primary)",
        fg: "var(--text-secondary)",
        "fg-muted": "var(--text-muted)",
      },
      // The type scale. Nothing on the site is smaller than caption.
      // page, heading and display step up on wider screens (see globals.css).
      fontSize: {
        caption: ["0.75rem", { lineHeight: "1rem", letterSpacing: "0.004em" }],
        small: ["0.875rem", { lineHeight: "1.25rem", letterSpacing: "0" }],
        body: ["1rem", { lineHeight: "1.5rem", letterSpacing: "-0.006em" }],
        title: ["1.0625rem", { lineHeight: "1.5rem", letterSpacing: "-0.009em" }],
        // Brand wordmark and modal titles: the old 3xl step, kept so the logo does not shrink.
        headline: ["var(--fs-headline)", { lineHeight: "1.1", letterSpacing: "-0.02em" }],
        heading: ["var(--fs-heading)", { lineHeight: "var(--lh-heading)", letterSpacing: "-0.017em" }],
        page: ["var(--fs-page)", { lineHeight: "var(--lh-page)", letterSpacing: "-0.024em" }],
        display: ["var(--fs-display)", { lineHeight: "var(--lh-display)", letterSpacing: "-0.032em" }],
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "system-ui", "sans-serif"],
        // Was aliased to the sans face, so every terminal strip, ledger index
        // and keycap rendered in Jakarta. Figures and code get a real mono.
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "Liberation Mono",
          "monospace",
        ],
      },
      // One corner family, so a control inside a card inside a sheet nests.
      borderRadius: {
        DEFAULT: "0.375rem",
        md: "0.5rem",
        lg: "0.625rem",
        xl: "0.875rem",
        "2xl": "1.125rem",
      },
      transitionDuration: { DEFAULT: "200ms" },
      // The one motion curve. Named so a component asks for "settle" instead
      // of retyping the bezier and drifting onto Tailwind's default ease.
      transitionTimingFunction: {
        DEFAULT: "cubic-bezier(0.32, 0.72, 0, 1)",
        settle: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
    },
  },
  plugins: [
    // Same hover-gating for group-hover (the future flag only covers the
    // plain `hover` variant). No named groups (group/foo) are used, so a
    // plain override is safe - verified, see share-card-modal (no
    // group-hover/* selectors reference it).
    plugin(({ addVariant }) => {
      addVariant(
        "group-hover",
        "@media (hover: hover) and (pointer: fine) { .group:hover & }"
      )
    }),
  ],
}
export default config
