"use client"

import * as React from "react"
import { EnergyLevel, TodayItemDTO } from "@/types"

import { isTodoCompleted } from "@/lib/domain/dashboard"
import { calendarDayOfWeek, getBrowserToday } from "@/lib/domain/date"
import { sortWithinStatusGroup } from "@/lib/domain/item-order"
import { triggerHaptic } from "@/lib/haptics"
import {
  formatLocalizedDate,
  formatLocalizedDays,
  useI18n,
} from "@/lib/i18n"
import type { QuoteItem } from "@/lib/quotes"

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
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

import { WeeklyProgressStrip } from "./weekly-progress-strip"

interface TodayCompassCardProps {
  items: TodayItemDTO[]
  dailyEnergy?: EnergyLevel | null
  dateStr?: string
  initialEnergy?: EnergyLevel | null
  initialNote?: string | null
  onEnergyChange?: (energy: EnergyLevel | null) => void
  embedded?: boolean
  weeklyHabitItems?: TodayItemDTO[]
  streakBeforeToday?: number
  pendingLandIds?: Set<string>
  isCelebrationFused?: boolean
  todayCircleRef?: React.Ref<HTMLDivElement>
  initialQuote?: QuoteItem
}

export function TodayCompassCard({
  items,
  dailyEnergy,
  dateStr,
  initialEnergy,
  initialNote,
  onEnergyChange,
  embedded = false,
  weeklyHabitItems,
  streakBeforeToday = 0,
  pendingLandIds,
  isCelebrationFused,
  todayCircleRef,
  initialQuote,
}: TodayCompassCardProps) {
  const { dict, format, locale } = useI18n()
  const compassDict = (dict.dashboard as any).compass || {}

  // Inline energy state
  const [energy, setEnergy] = React.useState<EnergyLevel | null>(
    initialEnergy ?? dailyEnergy ?? null
  )
  const [isSavingEnergy, setIsSavingEnergy] = React.useState(false)

  React.useEffect(() => {
    setEnergy(initialEnergy ?? dailyEnergy ?? null)
  }, [initialEnergy, dailyEnergy])

  // Daily Fuel quote state (always visible)
  const quoteLocale = locale === "zh" ? "zh" : "en"
  const [quote, setQuote] = React.useState<QuoteItem>(
    () => initialQuote ?? pickFallbackQuote(quoteLocale)
  )
  const [isFading, setIsFading] = React.useState(false)
  const [isRotating, setIsRotating] = React.useState(false)
  const [isCopied, setIsCopied] = React.useState(false)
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
    if (initialQuote) {
      setQuote(initialQuote)
      return
    }
    setQuote(pickFallbackQuote(quoteLocale))
  }, [initialQuote, dateStr, quoteLocale])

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

  const saveEnergy = async (nextEnergy: EnergyLevel) => {
    if (isSavingEnergy || nextEnergy === energy) return
    triggerHaptic("light")
    const previous = energy
    setEnergy(nextEnergy)
    onEnergyChange?.(nextEnergy)
    setIsSavingEnergy(true)
    try {
      const res = await fetch("/api/daily-energy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: dateStr ?? getBrowserToday(),
          energyLevel: nextEnergy,
          note: initialNote || undefined,
        }),
      })
      if (!res.ok) throw new Error(dict.common.notifications.saveFailed)
    } catch {
      setEnergy(previous)
      onEnergyChange?.(previous)
      toast({
        title: dict.common.notifications.saveFailed,
        variant: "destructive",
      })
    } finally {
      setIsSavingEnergy(false)
    }
  }

  // Separate Habits from TODOs
  const habitItems = React.useMemo(
    () =>
      items.filter((i) => i.type === "HABIT" || i.type === "QUIT_HABIT"),
    [items]
  )
  const stripHabits = React.useMemo(
    () => weeklyHabitItems ?? sortWithinStatusGroup(habitItems),
    [weeklyHabitItems, habitItems]
  )
  const totalHabitsCount = habitItems.length

  const restHabits = habitItems.filter((i) => i.todayCheckIn?.status === "REST")
  const checkedInHabitsCount = habitItems.filter((i) => !!i.todayCheckIn).length
  const visibleCheckedCount = habitItems.filter(
    (i) => Boolean(i.todayCheckIn) && !pendingLandIds?.has(i.id)
  ).length
  const pendingHabitsCount = totalHabitsCount - checkedInHabitsCount

  const pendingTodos = items.filter(
    (i) => i.type === "TODO" && !isTodoCompleted(i)
  )
  const pendingTodosCount = pendingTodos.length

  const effectiveDate = dateStr || getBrowserToday()
  const rawDow = calendarDayOfWeek(effectiveDate)
  const isoDow = ((rawDow + 6) % 7) + 1
  const daysLeftInWeek = Math.max(0, 7 - isoDow)

  // Determine State: REST | COMPLETED | IN_PROGRESS | EMPTY
  let state: "REST" | "COMPLETED" | "IN_PROGRESS" | "EMPTY" = "IN_PROGRESS"

  if (totalHabitsCount === 0) {
    state = "EMPTY"
  } else if (
    energy === "REST" ||
    (checkedInHabitsCount > 0 &&
      restHabits.length === checkedInHabitsCount &&
      pendingHabitsCount === 0)
  ) {
    state = "REST"
  } else if (pendingHabitsCount === 0) {
    state = "COMPLETED"
  } else {
    state = "IN_PROGRESS"
  }

  const effectiveFused =
    isCelebrationFused !== undefined
      ? isCelebrationFused
      : state === "COMPLETED" || state === "REST"

  const displayedStreak = streakBeforeToday + (effectiveFused ? 1 : 0)

  const headerTitle =
    state === "EMPTY"
      ? compassDict.titleEmpty
      : effectiveFused && state === "REST"
        ? compassDict.restTitle || compassDict.titleRest
        : effectiveFused && state === "COMPLETED"
          ? compassDict.allDoneTitle || compassDict.titleCompleted
          : compassDict.todayTitle || "Today"

  const formattedTodayLabel = React.useMemo(
    () =>
      formatLocalizedDate(effectiveDate, locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
    [effectiveDate, locale]
  )

  const progressRatioLabel =
    totalHabitsCount > 0
      ? format(compassDict.doneRatio || "{checked} of {total} done", {
          checked: visibleCheckedCount,
          total: totalHabitsCount,
        })
      : compassDict.badgeEmpty

  const weekCountdownLabel =
    daysLeftInWeek > 0
      ? format(compassDict.daysLeft, { count: daysLeftInWeek })
      : compassDict.lastDay

  const content = (
    <div
      data-completion-state={state.toLowerCase()}
      className="relative space-y-3 sm:space-y-4"
    >
      {/* Top Header: Today / All done + Date/Progress + Streak */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {embedded ? (
            <h1
              key={headerTitle}
              className="animate-row-settle text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-[26px]"
            >
              {headerTitle}
            </h1>
          ) : (
            <h2
              key={headerTitle}
              className="animate-row-settle text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-[26px]"
            >
              {headerTitle}
            </h2>
          )}
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm tabular-nums text-muted-foreground">
            <span>{formattedTodayLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{progressRatioLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="text-xs text-muted-foreground">
              {weekCountdownLabel}
            </span>
          </p>
        </div>

        {(totalHabitsCount > 0 || displayedStreak > 0) && (
          <div className="shrink-0 text-right">
            <div className="inline-flex items-center gap-1.5">
              {effectiveFused ? (
                <Icons.fireFill
                  aria-hidden="true"
                  className="h-4 w-4 animate-flame-ignite text-orange-500"
                />
              ) : (
                <Icons.fire
                  aria-hidden="true"
                  className="h-4 w-4 text-muted-foreground/70"
                />
              )}
              <span
                key={displayedStreak}
                className="animate-streak-tick-up text-lg font-semibold leading-none tabular-nums text-foreground"
              >
                {formatLocalizedDays(displayedStreak, locale)}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {compassDict.streakUnit || (locale === "zh" ? "连续" : "Streak")}
            </p>
          </div>
        )}
      </div>

      {/* 7-Day Weekly Strip with segmented Today circle */}
      <WeeklyProgressStrip
        habitItems={stripHabits}
        dateStr={effectiveDate}
        locale={locale}
        pendingLandIds={pendingLandIds}
        isCelebrationFused={effectiveFused}
        isRestDay={state === "REST"}
        todayCircleRef={todayCircleRef}
      />

      {/* Semantic progressbar hairline */}
      {totalHabitsCount > 0 && (
        <div
          role="progressbar"
          aria-label={compassDict.progressLabel}
          aria-valuemin={0}
          aria-valuemax={totalHabitsCount}
          aria-valuenow={checkedInHabitsCount}
          className="h-0.5 overflow-hidden rounded-full bg-border/40"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none",
              state === "REST"
                ? "bg-violet-600 dark:bg-violet-400"
                : "bg-[#16A34A] dark:bg-emerald-400"
            )}
            style={{
              width: `${(visibleCheckedCount / totalHabitsCount) * 100}%`,
            }}
          />
        </div>
      )}

      {pendingTodosCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {format(compassDict.secondaryTodo, {
            count: pendingTodosCount,
            s: pendingTodosCount > 1 ? "s" : "",
          })}
        </p>
      )}

      {/* Compact 4-pill Energy Segmented Control */}
      <div className="space-y-1.5">
        <div className="flex min-h-4 items-center justify-between gap-2">
          <span
            id="today-energy-label"
            className="text-xs font-medium text-muted-foreground"
          >
            {dict.dashboard.energySelector.title}
          </span>
          {isSavingEnergy && (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <Icons.spinner
                aria-hidden="true"
                className="h-3 w-3 animate-spin"
              />
              {dict.dashboard.energySelector.saving}
            </span>
          )}
        </div>
        <div
          role="group"
          aria-labelledby="today-energy-label"
          className="grid grid-cols-4 gap-1 rounded-xl bg-muted/60 p-1"
        >
          {(["HIGH", "NORMAL", "LOW", "REST"] as EnergyLevel[]).map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={energy === level}
              disabled={isSavingEnergy}
              onClick={() => saveEnergy(level)}
              className={cn(
                "min-h-10 rounded-lg px-1.5 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:text-sm",
                energy === level
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {
                dict.common.energy[
                  level.toLowerCase() as "high" | "normal" | "low" | "rest"
                ]
              }
            </button>
          ))}
        </div>
      </div>

      {/* Always-visible Daily Fuel quote block */}
      <div className="rounded-2xl bg-muted/40 px-3 py-2.5 text-sm dark:bg-muted/30 sm:px-3.5 sm:py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Icons.quotes
              aria-hidden="true"
              className="h-3.5 w-3.5 text-muted-foreground/80"
            />
            {compassDict.dailyWisdom}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCopyQuote}
              title={compassDict.copyQuote}
              aria-label={compassDict.copyQuote}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 text-xs text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icons.refresh
                aria-hidden="true"
                className={cn(
                  "h-3.5 w-3.5 transition-transform motion-reduce:transition-none",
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
          <blockquote className="text-[13.5px] leading-relaxed text-foreground/90">
            “{quote.quote}”
          </blockquote>
          <p className="mt-1 text-xs text-muted-foreground">— {quote.author}</p>
        </div>
      </div>
    </div>
  )

  if (embedded) {
    return content
  }

  return (
    <Card
      className={cn(
        "relative rounded-3xl border-border/60 bg-card p-5 shadow-[0_2px_20px_-4px_rgba(15,23,42,0.07),0_1px_3px_rgba(15,23,42,0.04)] dark:border-border/80 dark:shadow-none sm:p-6",
        state === "COMPLETED" && "border-emerald-500/30"
      )}
    >
      {content}
    </Card>
  )
}
