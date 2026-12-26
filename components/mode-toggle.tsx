"use client"

import * as React from "react"
import { useTheme } from "next-themes"

import { getDictionary, useI18n, type Locale } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Icons } from "@/components/icons"

export function ModeToggle({ locale: explicitLocale }: { locale?: Locale }) {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const i18n = useI18n()
  const locale = explicitLocale ?? i18n.locale
  const dict = explicitLocale ? getDictionary(explicitLocale) : i18n.dict
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  const toggleTheme = () => {
    const currentTheme = resolvedTheme || theme
    setTheme(currentTheme === "dark" ? "light" : "dark")
  }

  const fallbackLabel = dict.nav.actions.toggleTheme

  if (!mounted) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className="h-11 w-11 rounded-lg text-muted-foreground"
        aria-label={fallbackLabel}
      >
        <Icons.sun className="h-4 w-4" />
      </Button>
    )
  }

  const isDark = (resolvedTheme || theme) === "dark"
  const label = isDark
    ? dict.nav.actions.switchToLight
    : dict.nav.actions.switchToDark

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      className="h-11 w-11 rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      title={label}
      aria-label={label}
    >
      {isDark ? (
        <Icons.moon className="h-4 w-4 text-violet-400 transition-transform duration-200 hover:rotate-12" />
      ) : (
        <Icons.sun className="h-4 w-4 text-amber-500 transition-transform duration-200 hover:rotate-45" />
      )}
    </Button>
  )
}
