"use client"

import * as React from "react"
import { useTheme } from "next-themes"

import { useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Icons } from "@/components/icons"

export function ModeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const { locale } = useI18n()
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  const toggleTheme = () => {
    const currentTheme = resolvedTheme || theme
    setTheme(currentTheme === "dark" ? "light" : "dark")
  }

  const fallbackLabel = locale === "zh" ? "切换外观主题" : "Toggle theme"

  if (!mounted) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className="h-10 w-10 rounded-lg text-muted-foreground"
        aria-label={fallbackLabel}
      >
        <Icons.sun className="h-4 w-4" />
      </Button>
    )
  }

  const isDark = (resolvedTheme || theme) === "dark"
  const label = isDark
    ? locale === "zh"
      ? "切换为明亮模式"
      : "Switch to light mode"
    : locale === "zh"
      ? "切换为暗黑模式"
      : "Switch to dark mode"

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      className="h-10 w-10 rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
