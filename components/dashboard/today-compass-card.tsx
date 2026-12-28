"use client"

import * as React from "react"
import { EnergyLevel, TodayItemDTO } from "@/types"

import { categoryLabel } from "@/lib/category-label"
import {
  isHabitCompleteForToday,
  isHabitInTodayFocus,
  isHabitRecordedForToday,
  isProvisionalCheckIn,
} from "@/lib/domain/dashboard"
import { getBrowserToday } from "@/lib/domain/date"
import { sortWithinStatusGroup } from "@/lib/domain/item-order"
import { triggerHaptic } from "@/lib/haptics"
import { formatLocalizedDate, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

import {
  CategoryFilterToolbar,
  type DashboardCategoryOption,
} from "./habit-list-sections"
import { StreakFlame } from "./streak-flame"
import { WeeklyProgressStrip } from "./weekly-progress-strip"

interface TodayCompassCardProps {
  items: TodayItemDTO[]
  dailyEnergy?: EnergyLevel | null
  dateStr?: string
  initialNote?: string | null
  onEnergyChange?: (energy: EnergyLevel | null) => void
  embedded?: boolean
  categories?: DashboardCategoryOption[]
  selectedCategory?: string
  onSelectCategory?: (name: string) => void
  onOpenCategories?: (trigger: HTMLButtonElement) => void
  onJumpToNextRecord?: () => void
  streakBeforeToday?: number
}

export function TodayCompassCard({
  items,
  dailyEnergy,
  dateStr,
  initialNote,
  onEnergyChange,
  embedded = false,
  categories = [],
  selectedCategory = "ALL",
  onSelectCategory,
  onOpenCategories,
  onJumpToNextRecord,
  streakBeforeToday = 0,
}: TodayCompassCardProps) {
  const { dict, format, locale } = useI18n()
  const compassDict = dict.dashboard.compass

  // Inline energy state
  const [energy, setEnergy] = React.useState<EnergyLevel | null>(
    dailyEnergy ?? null
  )
  const [isSavingEnergy, setIsSavingEnergy] = React.useState(false)
  const [filterOpen, setFilterOpen] = React.useState(false)
  const [energyOpen, setEnergyOpen] = React.useState(false)
  const filterTrigger = React.useRef<HTMLButtonElement>(null)
  const openingCategoryManager = React.useRef(false)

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
  const rhythmCount = habitItems.filter(isHabitCompleteForToday).length
  const pendingHabitsCount = totalHabitsCount - checkedInHabitsCount

  const effectiveDate = dateStr || getBrowserToday()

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
    totalHabitsCount > 0 && rhythmCount === totalHabitsCount
  const effectiveFused =
    rhythmCompleted && !habitItems.some(isProvisionalCheckIn)

  const displayedStreak = streakBeforeToday + (effectiveFused ? 1 : 0)
  const rhythmFill = totalHabitsCount ? rhythmCount / totalHabitsCount : 0

  const headerTitle =
    state === "EMPTY"
      ? compassDict.titleEmpty
      : state === "REST"
        ? compassDict.restTitle
        : state === "COMPLETED"
          ? rhythmCompleted
            ? effectiveFused
              ? compassDict.allDoneTitle
              : compassDict.todayTitle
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
          checked: checkedInHabitsCount,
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

  const filterLabel =
    selectedCategory !== "ALL"
      ? categoryLabel(
          categories.find((category) => category.name === selectedCategory) ?? {
            name: selectedCategory,
          },
          locale
        )
      : dict.dashboard.actions.filter

  const energyLabel = energy
    ? dict.common.energy[energy.toLowerCase() as Lowercase<EnergyLevel>]
    : dict.dashboard.energySelector.unset
  const energyLabelId = React.useId()

  return (
    <div data-completion-state={state.toLowerCase()}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-ui-meta text-muted-foreground">
            {formattedTodayLabel}
          </p>
          <Heading className="text-ui-page font-semibold text-foreground">
            {headerTitle}
          </Heading>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Popover
            open={energyOpen}
            onOpenChange={(open) => {
              setEnergyOpen(open)
              if (open) setFilterOpen(false)
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={
                  energy
                    ? format(dict.dashboard.energySelector.trigger, {
                        energy: energyLabel,
                      })
                    : dict.dashboard.energySelector.title
                }
                className="inline-flex min-h-11 items-center gap-1 rounded-md px-1.5 text-ui-meta font-medium text-muted-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icons.highEnergy
                  aria-hidden="true"
                  className="size-4 shrink-0"
                />
                <span>{energyLabel}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent
              aria-labelledby={energyLabelId}
              align="end"
              className="w-[min(17rem,calc(100vw-1.5rem))] rounded-xl"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <span
                    id={energyLabelId}
                    className="text-ui-meta font-medium text-muted-foreground"
                  >
                    {dict.dashboard.energySelector.title}
                  </span>
                  {isSavingEnergy && (
                    <span
                      role="status"
                      className="text-ui-meta text-muted-foreground"
                    >
                      {dict.dashboard.energySelector.saving}
                    </span>
                  )}
                </div>
                <div
                  role="group"
                  aria-labelledby={energyLabelId}
                  className="grid grid-cols-2 gap-1 rounded-lg bg-muted/60 p-1"
                >
                  {(["HIGH", "NORMAL", "LOW", "REST"] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      aria-pressed={energy === level}
                      disabled={isSavingEnergy}
                      onClick={() => saveEnergy(level)}
                      className={cn(
                        "min-h-11 rounded-md px-2 text-ui-meta font-medium [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                        energy === level
                          ? "bg-card text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {
                        dict.common.energy[
                          level.toLowerCase() as Lowercase<EnergyLevel>
                        ]
                      }
                    </button>
                  ))}
                </div>
              </div>
            </PopoverContent>
          </Popover>
          <Popover
            open={filterOpen}
            onOpenChange={(open) => {
              setFilterOpen(open)
              if (open) setEnergyOpen(false)
            }}
          >
            <PopoverTrigger asChild>
              <button
                ref={filterTrigger}
                type="button"
                className="inline-flex min-h-11 min-w-0 max-w-24 items-center gap-1.5 rounded-md px-1.5 text-ui-meta font-medium text-muted-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-48"
                aria-haspopup="menu"
                aria-label={
                  selectedCategory === "ALL"
                    ? undefined
                    : `${dict.dashboard.actions.filter}: ${filterLabel}`
                }
                title={filterLabel}
              >
                <span className="truncate">{filterLabel}</span>
                <Icons.mixer
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </button>
            </PopoverTrigger>
            <PopoverContent
              aria-label={dict.dashboard.actions.filter}
              align="end"
              className="w-[min(20rem,calc(100vw-1.5rem))] rounded-xl p-3"
              onCloseAutoFocus={(event) => {
                if (openingCategoryManager.current) {
                  event.preventDefault()
                  openingCategoryManager.current = false
                }
              }}
            >
              {onSelectCategory && (
                <CategoryFilterToolbar
                  categories={categories}
                  selectedCategory={selectedCategory}
                  onSelectCategory={(name) => {
                    onSelectCategory(name)
                    setFilterOpen(false)
                  }}
                  onOpenManager={() => {
                    if (!filterTrigger.current || !onOpenCategories) return
                    openingCategoryManager.current = true
                    setFilterOpen(false)
                    onOpenCategories(filterTrigger.current)
                  }}
                />
              )}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {totalHabitsCount > 0 && (
        <div
          data-today-rhythm=""
          className={cn(
            "mt-3 rounded-2xl border px-3 py-2.5 transition-colors duration-200 motion-reduce:transition-none sm:px-4",
            state === "COMPLETED"
              ? "border-state-complete/25 bg-state-complete/5"
              : state === "REST"
                ? "border-state-rest/25 bg-state-rest/5"
                : "border-border/70 bg-card"
          )}
        >
          <div className="flex items-center gap-2.5 sm:gap-4">
            <StreakFlame
              days={displayedStreak}
              fill={rhythmFill}
              fused={effectiveFused}
              rest={state === "REST"}
            />
            <WeeklyProgressStrip
              habitItems={stripHabits}
              dateStr={effectiveDate}
              isCelebrationFused={effectiveFused}
              isRestDay={state === "REST"}
              className="min-w-0 flex-1"
            />
          </div>

          <div className="mt-1 flex min-w-0 items-center gap-3">
            <div
              role="progressbar"
              aria-label={compassDict.progressLabel}
              aria-valuemin={0}
              aria-valuemax={totalHabitsCount}
              aria-valuenow={checkedInHabitsCount}
              aria-valuetext={progressRatioLabel}
              className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn(
                  "h-full origin-left rounded-full transition-transform duration-150 motion-reduce:transition-none",
                  state === "REST" ? "bg-state-rest" : "bg-state-complete-solid"
                )}
                style={{
                  transform: `scaleX(${checkedInHabitsCount / totalHabitsCount})`,
                }}
              />
            </div>
            <button
              type="button"
              onClick={onJumpToNextRecord}
              disabled={!onJumpToNextRecord}
              aria-label={
                onJumpToNextRecord
                  ? format(compassDict.jumpToNext, {
                      progress: progressRatioLabel,
                    })
                  : progressRatioLabel
              }
              className="group -my-3.5 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md px-1 text-ui-meta tabular-nums text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:hover:text-foreground"
            >
              <span
                data-full-count={fullProgressLabel}
                className="inline-grid after:invisible after:col-start-1 after:row-start-1 after:content-[attr(data-full-count)]"
              >
                <span
                  aria-live="polite"
                  aria-atomic="true"
                  className="col-start-1 row-start-1"
                >
                  {progressRatioLabel}
                </span>
              </span>
              <Icons.down
                aria-hidden="true"
                className="size-3.5 group-disabled:invisible"
              />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
