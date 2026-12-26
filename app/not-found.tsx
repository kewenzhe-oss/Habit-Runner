"use client"

import Link from "next/link"

import { I18nProvider, useI18n } from "@/lib/i18n"
import { buttonVariants } from "@/components/ui/button"

function NotFoundContent() {
  const { locale } = useI18n()
  const isChinese = locale === "zh"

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
        {isChinese ? "找不到这个页面" : "We could not find that view"}
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        {isChinese
          ? "链接可能已失效，或这个事项已被归档。"
          : "The link may be outdated, or the item may have been archived."}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/dashboard"
          className={buttonVariants({ className: "min-h-11" })}
        >
          {isChinese ? "回到今日行动" : "Go to dashboard"}
        </Link>
        <Link
          href="/"
          className={buttonVariants({
            variant: "outline",
            className: "min-h-11",
          })}
        >
          {isChinese ? "回到首页" : "Return home"}
        </Link>
      </div>
    </main>
  )
}

export default function NotFound() {
  return (
    <I18nProvider>
      <NotFoundContent />
    </I18nProvider>
  )
}
