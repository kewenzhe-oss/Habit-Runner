"use client"

import { getDictionary, useI18n, type Locale } from "@/lib/i18n"

export function SkipToContentLink({
  locale: explicitLocale,
}: {
  locale?: Locale
}) {
  const i18n = useI18n()
  const dict = explicitLocale ? getDictionary(explicitLocale) : i18n.dict

  return (
    <a
      href="#main-content"
      className="fixed left-3 top-3 z-[100] -translate-y-20 rounded-md bg-background px-4 py-3 text-sm font-semibold shadow-lg focus:translate-y-0 focus:outline-none focus:ring-2 focus:ring-ring"
    >
      {dict.nav.actions.skipToContent}
    </a>
  )
}
