"use client"

import Link from "next/link"

import { useI18n } from "@/lib/i18n"
import { buttonVariants } from "@/components/ui/button"

export default function ItemNotFound() {
  const { locale } = useI18n()
  const isChinese = locale === "zh"

  return (
    <section className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
        404
      </p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">
        {isChinese ? "找不到这个事项" : "We could not find that item"}
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        {isChinese
          ? "链接可能已失效，或这个事项已被删除。"
          : "The link may be outdated, or the item may have been deleted."}
      </p>
      <Link
        href="/dashboard"
        className={buttonVariants({ className: "mt-6 min-h-11" })}
      >
        {isChinese ? "回到今日行动" : "Go to dashboard"}
      </Link>
    </section>
  )
}
