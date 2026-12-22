"use client"

import { useId, useRef, useState } from "react"
import { Check, Loader2 } from "lucide-react"
import {
  normalizeEmail,
  validateWaitlistSubmission,
  waitlistProblemMessage,
  type WaitlistProblem,
} from "@/lib/waitlist/validation"
import { markWaitlistJoined } from "@/lib/waitlist/client-storage"

type Status = "idle" | "submitting" | "success"

type AlertsWaitlistFormProps = {
  /**
   * `card` is the standalone form used on /alerts. `embedded` drops the outer
   * card so the same controls can sit inside the landing-page popup without
   * stacking a card on a card.
   */
  variant?: "card" | "embedded"
  onSuccess?: () => void
}

type ServerResponse = {
  ok?: boolean
  error?: string
  message?: string
}


/**
 * The only interactive part of /alerts. Kept as an island so the page itself
 * stays server-rendered, matching the rest of the site.
 *
 * A success state is shown only after the API route confirms the row exists in
 * Postgres; every failure path leaves the form intact with the input preserved.
 */
export default function AlertsWaitlistForm({
  variant = "card",
  onSuccess,
}: AlertsWaitlistFormProps = {}) {
  const embedded = variant === "embedded"
  const emailId = useId()
  const consentId = useId()
  const errorId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const consentRef = useRef<HTMLInputElement>(null)

  const [email, setEmail] = useState("")
  const [consent, setConsent] = useState(false)
  const [status, setStatus] = useState<Status>("idle")
  const [fieldError, setFieldError] = useState<{ target: "email" | "consent"; message: string } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [honeypot, setHoneypot] = useState("")

  const submitting = status === "submitting"
  const emailError = fieldError?.target === "email" ? fieldError.message : null
  const consentError = fieldError?.target === "consent" ? fieldError.message : null
  const describedBy =
    [embedded ? null : `${emailId}-hint`, emailError ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    setFormError(null)

    const local = validateWaitlistSubmission({ email, consent })
    if (!local.ok) {
      const target = local.problem === "consent_required" ? "consent" : "email"
      setFieldError({ target, message: waitlistProblemMessage(local.problem) })
      if (target === "consent") consentRef.current?.focus()
      else inputRef.current?.focus()
      return
    }

    setFieldError(null)
    setStatus("submitting")

    try {
      const response = await fetch("/api/alerts/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizeEmail(email),
          consent: true,
          website: honeypot,
        }),
      })

      const data = (await response.json().catch(() => ({}))) as ServerResponse

      if (response.ok && data.ok) {
        markWaitlistJoined()
        setStatus("success")
        onSuccess?.()
        return
      }

      setStatus("idle")
      const problem = data.error as WaitlistProblem | undefined
      if (problem === "empty" || problem === "malformed" || problem === "too_long") {
        setFieldError({ target: "email", message: waitlistProblemMessage(problem) })
        inputRef.current?.focus()
        return
      }
      if (problem === "consent_required") {
        setFieldError({ target: "consent", message: waitlistProblemMessage(problem) })
        consentRef.current?.focus()
        return
      }
      setFormError(
        data.message ??
          (response.status === 429
            ? "Too many attempts. Try again in a few minutes."
            : "Could not join the waitlist just now. Try again shortly.")
      )
    } catch {
      setStatus("idle")
      setFormError("Could not reach the server. Check your connection and try again.")
    }
  }

  if (status === "success") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-good/30 dark:border-good/25 bg-good/[0.06] dark:bg-good/[0.08] p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-good/15 text-good dark:text-good shrink-0">
            <Check size={15} className="draw-check" />
          </span>
          <div className="min-w-0">
            <p className="text-body font-display font-semibold text-fg-strong">You are on the waitlist.</p>
            <p className="mt-1 text-small font-sans leading-6 text-fg-muted">
              We will send one email to that address when Model Alerts opens. Nothing else, and no marketing.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className={
        embedded
          ? ""
          : "tile p-4 sm:p-6"
      }
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={emailId} className="text-small font-sans font-medium text-fg">
          Email address
        </label>
        <input
          ref={inputRef}
          id={emailId}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          spellCheck={false}
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            if (emailError) setFieldError(null)
          }}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={describedBy}
          placeholder="name@example.com"
          disabled={submitting}
          style={{ outline: "none" }}
          className="w-full rounded-lg border border-[var(--field-edge)] bg-[var(--surface-field)] px-3 py-2.5 text-body font-sans text-fg-strong shadow-sm placeholder:text-fg-muted transition-colors duration-150 focus:border-accent-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/20 disabled:cursor-not-allowed disabled:opacity-60"
        />
        {!embedded && (
          <p id={`${emailId}-hint`} className="text-small font-sans text-fg-muted">
            Stored so we can send the launch email. Not shared, not sold.
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2.5">
        <input
          ref={consentRef}
          id={consentId}
          name="consent"
          type="checkbox"
          checked={consent}
          onChange={(event) => {
            setConsent(event.target.checked)
            if (consentError) setFieldError(null)
          }}
          disabled={submitting}
          aria-invalid={consentError ? true : undefined}
          aria-describedby={consentError ? errorId : undefined}
          className="w-4 h-4 shrink-0 rounded border border-black/25 dark:border-white/25 accent-accent cursor-pointer disabled:cursor-not-allowed"
        />
        <label
          htmlFor={consentId}
          className="text-small font-sans leading-5 text-fg cursor-pointer select-none"
        >
          Email me once when Model Alerts launches.
        </label>
      </div>

      {!embedded && (
        <p className="mt-3 text-small font-sans leading-5 text-fg-muted">
          This is a one-time launch announcement, not a subscription. Joining the waitlist does not turn on model
          notifications, and you are not added to any mailing list beyond that single message.
        </p>
      )}

      {fieldError && (
        <p id={errorId} role="alert" className="mt-3 text-small font-sans text-red-600 dark:text-red-400">
          {fieldError.message}
        </p>
      )}
      {formError && (
        <p role="alert" className="mt-3 text-small font-sans text-red-600 dark:text-red-400">
          {formError}
        </p>
      )}

      {/* Honeypot: visually hidden, removed from tab order and assistive tech. */}
      <div className="sr-only" aria-hidden="true">
        <label htmlFor={`${emailId}-website`}>Website</label>
        <input
          id={`${emailId}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(event) => setHoneypot(event.target.value)}
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className={`mt-5 inline-flex ${
          embedded ? "w-full" : "w-full sm:w-auto"
        } items-center justify-center gap-1.5 h-9 px-4 text-small font-sans font-medium tracking-wide ink-solid hover:bg-accent dark:hover:bg-accent dark:hover:text-white border border-black dark:border-white hover:border-accent rounded-lg shadow-sm hover:shadow-md hover:shadow-accent/20 active:scale-[0.97] transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-150 select-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:bg-black dark:disabled:hover:bg-[var(--surface-raised)] disabled:active:scale-100`}
      >
        {submitting ? (
          <>
            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            <span>Joining...</span>
          </>
        ) : (
          <span>Join the waitlist</span>
        )}
      </button>
    </form>
  )
}
