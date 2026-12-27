"use client"

import * as React from "react"

import { useI18n } from "@/lib/i18n"
import type { QuoteItem } from "@/lib/quotes"
import { cn } from "@/lib/utils"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

const FALLBACK_QUOTES: Record<"zh" | "en", QuoteItem[]> = {
  zh: [
    {
      quote: "每天一点，时间会放大。",
      author: "Habit Runner",
    },
    {
      quote: "千里之行，始于足下。",
      author: "老子",
    },
  ],
  en: [
    {
      quote: "A little every day, magnified over time.",
      author: "Habit Runner",
    },
    {
      quote: "What you do today can improve all your tomorrows.",
      author: "Ralph Marston",
    },
  ],
}

function pickFallbackQuote(
  locale: "zh" | "en",
  excludeQuote?: string
): QuoteItem {
  const pool = FALLBACK_QUOTES[locale]
  const candidate = pool.find((q) => q.quote !== excludeQuote)
  return candidate || pool[0]
}

export function DailyFuel({ initialQuote }: { initialQuote?: QuoteItem }) {
  const { dict, locale } = useI18n()
  const compassDict = dict.dashboard.compass
  const quoteLocale = locale
  const [quote, setQuote] = React.useState<QuoteItem>(
    () => initialQuote ?? pickFallbackQuote(quoteLocale)
  )
  const [isFading, setIsFading] = React.useState(false)
  const [isRotating, setIsRotating] = React.useState(false)
  const [isCopied, setIsCopied] = React.useState(false)
  const previousLocaleRef = React.useRef(quoteLocale)
  const shuffleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  )
  const rotateTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  )
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    return () => {
      if (shuffleTimerRef.current) clearTimeout(shuffleTimerRef.current)
      if (rotateTimerRef.current) clearTimeout(rotateTimerRef.current)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  React.useEffect(() => {
    const localeChanged = previousLocaleRef.current !== quoteLocale
    previousLocaleRef.current = quoteLocale
    if (initialQuote && !localeChanged) {
      setQuote(initialQuote)
      return
    }
    setQuote(pickFallbackQuote(quoteLocale))
  }, [initialQuote, quoteLocale])

  const handleShuffleQuote = () => {
    setIsRotating(true)
    setIsFading(true)
    if (shuffleTimerRef.current) clearTimeout(shuffleTimerRef.current)
    if (rotateTimerRef.current) clearTimeout(rotateTimerRef.current)
    const currentQuoteText = quote?.quote
    shuffleTimerRef.current = setTimeout(async () => {
      try {
        if (typeof fetch === "function") {
          const params = new URLSearchParams({
            locale: quoteLocale,
            ...(currentQuoteText ? { exclude: currentQuoteText } : {}),
          })
          const res = await fetch(`/api/quotes/random?${params.toString()}`)
          if (res.ok) {
            const nextQuote = (await res.json()) as QuoteItem
            if (nextQuote?.quote) {
              setQuote(nextQuote)
              setIsFading(false)
              rotateTimerRef.current = setTimeout(
                () => setIsRotating(false),
                350
              )
              return
            }
          }
        }
      } catch {
        // Fallback below if network or fetch is unavailable
      }
      setQuote((prev) => pickFallbackQuote(quoteLocale, prev?.quote))
      setIsFading(false)
      rotateTimerRef.current = setTimeout(() => setIsRotating(false), 350)
    }, 150)
  }

  const handleCopyQuote = async () => {
    if (!quote) return
    try {
      await navigator.clipboard.writeText(`"${quote.quote}" — ${quote.author}`)
      setIsCopied(true)
      toast({
        title: compassDict.quoteCopied || "金句已复制到剪贴板",
      })
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setIsCopied(false), 2000)
    } catch {
      // ignore
    }
  }

  return (
    <section
      aria-labelledby="daily-fuel-heading"
      className="rounded-2xl border border-border/60 bg-muted/40 px-4 py-3 text-sm dark:bg-muted/30"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="daily-fuel-heading"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground"
        >
          <Icons.quotes
            aria-hidden="true"
            className="h-3.5 w-3.5 text-muted-foreground/80"
          />
          {compassDict.dailyWisdom}
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopyQuote}
            title={compassDict.copyQuote}
            aria-label={compassDict.copyQuote}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isCopied ? (
              <Icons.check
                aria-hidden="true"
                className="h-3.5 w-3.5 text-emerald-600"
              />
            ) : (
              <Icons.copy aria-hidden="true" className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={handleShuffleQuote}
            title={compassDict.shuffleQuote}
            aria-label={compassDict.shuffleQuote}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-xs text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Icons.refresh
              aria-hidden="true"
              className={cn(
                "h-3.5 w-3.5 transition-transform motion-reduce:transform-none motion-reduce:transition-none",
                isRotating && "rotate-180"
              )}
            />
            {compassDict.shuffleQuote}
          </button>
        </div>
      </div>
      <div
        className={cn(
          "mt-1 transition-[opacity,transform] duration-300 ease-out motion-reduce:transform-none sm:mt-1.5",
          isFading ? "-translate-y-0.5 opacity-0" : "translate-y-0 opacity-100"
        )}
      >
        <blockquote className="max-w-prose text-pretty text-ui-body text-foreground/90">
          “{quote.quote}”
        </blockquote>
        <p className="mt-1 text-ui-meta text-muted-foreground">
          — {quote.author}
        </p>
      </div>
    </section>
  )
}
