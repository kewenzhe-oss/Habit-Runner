"use client"

import * as React from "react"
import Link from "next/link"

import { useI18n } from "@/lib/i18n"
import { buttonVariants } from "@/components/ui/button"

export default function PrivateApplicationError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const { locale } = useI18n()

  React.useEffect(() => {
    console.error("Private application render failed", {
      digest: error.digest,
      message: error.message,
    })
  }, [error])

  return (
    <section className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
        {locale === "zh" ? "发生问题" : "Something went wrong"}
      </p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">
        {locale === "zh"
          ? "目前无法加载这个页面"
          : "This view could not be loaded"}
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        {locale === "zh"
          ? "你的数据已安全保存，可以重新加载或回到今日行动。"
          : "Your saved data is safe. Try loading the view again or return to the dashboard."}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className={buttonVariants({ className: "min-h-11" })}
        >
          {locale === "zh" ? "再试一次" : "Try again"}
        </button>
        <Link
          href="/dashboard"
          className={buttonVariants({
            variant: "outline",
            className: "min-h-11",
          })}
        >
          {locale === "zh" ? "回到今日行动" : "Go to dashboard"}
        </Link>
      </div>
    </section>
  )
}
