"use client"

import * as React from "react"
import { EnergyLevel, TodayItemDTO } from "@/types"

import {
  isHabitCompleteForToday,
  isHabitInTodayFocus,
  isHabitRecordedForToday,
  isTodoCompleted,
} from "@/lib/domain/dashboard"
import { calendarDayOfWeek, getBrowserToday } from "@/lib/domain/date"
import { sortWithinStatusGroup } from "@/lib/domain/item-order"
import { triggerHaptic } from "@/lib/haptics"
import { formatLocalizedDate, formatLocalizedDays, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

import { WeeklyProgressStrip } from "./weekly-progress-strip"

interface TodayCompassCardProps {
  items: TodayItemDTO[]
  dailyEnergy?: EnergyLevel | null
  dateStr?: string
  initialNote?: string | null
  onEnergyChange?: (energy: EnergyLevel | null) => void
  embedded?: boolean
  streakBeforeToday?: number
  pendingLandIds?: Set<string>
  isCelebrationFused?: boolean
  todayCircleRef?: React.Ref<HTMLDivElement>
}

export function TodayCompassCard({
  items,
  dailyEnergy,
  dateStr,
  initialNote,
  onEnergyChange,
  embedded = false,
  streakBeforeToday = 0,
  pendingLandIds,
  isCelebrationFused,
  todayCircleRef,
}: TodayCompassCardProps) {
  const { dict, format, locale } = useI18n()
  const compassDict = dict.dashboard.compass

  // Inline energy state
  const [energy, setEnergy] = React.useState<EnergyLevel | null>(
    dailyEnergy ?? null
  )
  const [isSavingEnergy, setIsSavingEnergy] = React.useState(false)

  React.useEffect(() => {
    setEnergy(dailyEnergy ?? null)
  }, [dailyEnergy])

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
      items.filter(
        (item) =>
          (item.type === "HABIT" || item.type === "QUIT_HABIT") &&
          isHabitInTodayFocus(item)
      ),
    [items]
  )
  const stripHabits = React.useMemo(
    () => sortWithinStatusGroup(habitItems),
    [habitItems]
  )
  const totalHabitsCount = habitItems.length

  const restHabits = habitItems.filter((i) => i.todayCheckIn?.status === "REST")
  const checkedInHabitsCount = habitItems.filter(isHabitRecordedForToday).length
  const visibleCheckedCount = habitItems.filter(
    (item) => isHabitRecordedForToday(item) && !pendingLandIds?.has(item.id)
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

  const rhythmCompleted =
    totalHabitsCount > 0 && habitItems.every(isHabitCompleteForToday)
  const effectiveFused =
    rhythmCompleted && (isCelebrationFused ?? !pendingLandIds?.size)

  const displayedStreak = streakBeforeToday + (effectiveFused ? 1 : 0)

  const headerTitle =
    state === "EMPTY"
      ? compassDict.titleEmpty
      : state === "REST"
        ? compassDict.restTitle
        : state === "COMPLETED" && visibleCheckedCount === totalHabitsCount
          ? rhythmCompleted
            ? compassDict.allDoneTitle
            : compassDict.titleCompleted
          : compassDict.todayTitle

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
      ? format(compassDict.doneRatio, {
          checked: visibleCheckedCount,
          total: totalHabitsCount,
        })
      : compassDict.badgeEmpty
  const fullProgressLabel =
    totalHabitsCount > 0
      ? format(compassDict.doneRatio, {
          checked: totalHabitsCount,
          total: totalHabitsCount,
        })
      : progressRatioLabel
  const Heading = embedded ? "h1" : "h2"

  const weekCountdownLabel =
    daysLeftInWeek > 0
      ? format(compassDict.daysLeft, { count: daysLeftInWeek })
      : compassDict.lastDay

  const content = (
    <div
      data-completion-state={state.toLowerCase()}
      className="relative space-y-3 [container:today-compass/inline-size] sm:space-y-4"
    >
      {/* Top Header: Today / All done + Date/Progress + Streak */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <Heading className="text-ui-title font-semibold text-foreground sm:text-ui-page sm:tracking-tight">
            {headerTitle}
          </Heading>
          {(totalHabitsCount > 0 || displayedStreak > 0) && (
            <div className="inline-flex flex-wrap items-baseline gap-x-1.5">
              {effectiveFused ? (
                <Icons.fireFill
                  aria-hidden="true"
                  className="animate-flame-ignite h-4 w-4 self-center text-orange-500"
                />
              ) : (
                <Icons.fire
                  aria-hidden="true"
                  className="h-4 w-4 self-center text-muted-foreground/70"
                />
              )}
              <span className="text-ui-section font-semibold tabular-nums text-foreground">
                {formatLocalizedDays(displayedStreak, locale)}
              </span>
              <span className="text-ui-meta text-muted-foreground">
                {compassDict.streakUnit}
              </span>
            </div>
          )}
        </div>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-ui-meta tabular-nums text-muted-foreground">
          <span>{formattedTodayLabel}</span>
          {/* Reserve the width of the full count before the last save. */}
          <span
            className="inline-grid min-w-0 after:invisible after:col-start-1 after:row-start-1 after:content-[attr(data-full-count)]"
            data-full-count={fullProgressLabel}
          >
            <span aria-live="polite" className="col-start-1 row-start-1">
              {progressRatioLabel}
            </span>
          </span>
        </p>
      </div>

      {/* 7-Day Weekly Strip with segmented Today circle */}
      <WeeklyProgressStrip
        habitItems={stripHabits}
        dateStr={effectiveDate}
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
          aria-valuenow={visibleCheckedCount}
          aria-valuetext={progressRatioLabel}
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

      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{weekCountdownLabel}</span>
        {pendingTodosCount > 0 && (
          <span>
            {format(compassDict.secondaryTodo, {
              count: pendingTodosCount,
              s: pendingTodosCount > 1 ? "s" : "",
            })}
          </span>
        )}
      </div>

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
          className="today-energy-options grid gap-1 rounded-xl bg-muted/60 p-1"
        >
          {(["HIGH", "NORMAL", "LOW", "REST"] as EnergyLevel[]).map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={energy === level}
              disabled={isSavingEnergy}
              onClick={() => saveEnergy(level)}
              className={cn(
                "min-h-11 min-w-0 rounded-lg px-1 py-2 text-ui-meta font-medium transition-colors [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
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
