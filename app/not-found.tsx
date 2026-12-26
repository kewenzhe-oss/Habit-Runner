import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"

export default function NotFound() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex min-h-[70vh] w-full max-w-xl scroll-mt-16 flex-col items-center justify-center px-6 text-center focus-visible:outline-none"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
        404
      </p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">
        We could not find that view
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        The link may be outdated, or the item may have been archived.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/dashboard"
          className={buttonVariants({ className: "min-h-11" })}
        >
          Go to dashboard
        </Link>
        <Link
          href="/"
          className={buttonVariants({
            variant: "outline",
            className: "min-h-11",
          })}
        >
          Return home
        </Link>
      </div>
    </main>
  )
}
