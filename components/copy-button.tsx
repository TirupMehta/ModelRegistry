"use client"

import { Check, Copy } from "lucide-react"
import { capture } from "@/lib/analytics"
import { useCopy } from "@/lib/use-copy"

interface CopyButtonProps {
  text: string
  label?: string
  copiedLabel?: string
  className?: string
}

export default function CopyButton({
  text,
  label = "Copy prompt",
  copiedLabel = "Copied",
  className = "",
}: CopyButtonProps) {
  const { copied, copy } = useCopy(2000)

  const handleCopy = async () => {
    const ok = await copy(text)
    if (ok) capture("content_copied", { label })
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-9 rounded-md text-small font-sans font-medium cursor-pointer select-none transition-colors duration-200 active:scale-95 outline outline-1 -outline-offset-1 ${
        copied
          ? "bg-good/10 outline-good/50 text-good dark:text-good"
          : "outline-transparent"
      } ${className}`}
    >
      {copied ? (
        <Check size={13} className="draw-check shrink-0" />
      ) : (
        <Copy size={13} />
      )}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  )
}
