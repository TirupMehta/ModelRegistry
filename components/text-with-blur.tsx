import type { ReactNode } from "react"

interface TextWithBlurProps {
  children: ReactNode
  className?: string
}

// A layout wrapper only. It used to accept a `delay` that nothing read, which
// made callers believe they were getting a staggered reveal. The reveal lives
// in CSS (`.reveal` in globals.css) where the browser supports scroll-driven
// animation, so this stays a server component with no JavaScript at all.
export default function TextWithBlur({ children, className = "" }: TextWithBlurProps) {
  return <div className={`reveal ${className}`}>{children}</div>
}
