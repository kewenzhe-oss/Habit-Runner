"use client"

import * as React from "react"
import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"

export default function ApplicationError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  React.useEffect(() => {
    console.error("Application render failed", {
      digest: error.digest,
      message: error.message,
    })
  }, [error])

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex min-h-[70vh] w-full max-w-xl scroll-mt-16 flex-col items-center justify-center px-6 text-center focus-visible:outline-none"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
        Something went wrong
      </p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">
        This view could not be loaded
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Your saved data is safe. Try loading the view again, or return to the
        dashboard.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className={buttonVariants({ className: "min-h-11" })}
        >
          Try again
        </button>
        <Link
          href="/dashboard"
          className={buttonVariants({
            variant: "outline",
            className: "min-h-11",
          })}
        >
          Go to dashboard
        </Link>
      </div>
    </main>
  )
}
