"use client"

import { useI18n } from "@/lib/i18n"

export function PageLoading() {
  const { dict } = useI18n()
  const label = dict.common.status.loading

  return (
    <div
      role="status"
      aria-label={label}
      data-page-loading=""
      className="mx-auto max-w-2xl"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        <div className="flex min-h-[3.5rem] items-end justify-between">
          <div className="space-y-2 py-1">
            <div className="h-3 w-24 rounded bg-muted" />
            <div className="h-6 w-20 rounded bg-muted" />
          </div>
          <div className="mb-2 h-4 w-16 rounded bg-muted" />
        </div>
        <div className="mt-3 h-1 rounded-full bg-muted" />
        <div className="mt-0.5 flex min-h-11 items-center justify-between">
          <div className="h-3 w-24 rounded bg-muted" />
          <div className="h-3 w-12 rounded bg-muted" />
        </div>
        <div className="mb-2 mt-3 h-5 w-16 rounded bg-muted" />
        <div className="divide-y divide-border/70 rounded-xl border border-border/80 bg-card">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div
              key={row}
              data-loading-row=""
              className="flex min-h-14 items-center justify-between px-3"
            >
              <div className="h-3 w-28 rounded-full bg-muted" />
              <div className="mr-11 size-5 rounded-full bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
