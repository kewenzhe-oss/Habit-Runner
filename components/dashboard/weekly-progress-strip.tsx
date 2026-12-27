"use client"

import * as React from "react"
import { TodayItemDTO } from "@/types"

import { isHabitCompleteForToday } from "@/lib/domain/dashboard"
import { getBrowserToday, getCalendarWeekDates } from "@/lib/domain/date"
import { formatLocalizedDate, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Icons } from "@/components/icons"

const WEEKDAY_SHORT_ZH = ["一", "二", "三", "四", "五", "六", "日"]
const WEEKDAY_SHORT_EN = ["M", "T", "W", "T", "F", "S", "S"]

function roundCoord(value: number): string {
  return value.toFixed(3)
}

function createWedgePath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const x1 = cx + r * Math.cos(startAngle)
  const y1 = cy + r * Math.sin(startAngle)
  const x2 = cx + r * Math.cos(endAngle)
  const y2 = cy + r * Math.sin(endAngle)
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0
  return `M ${cx} ${cy} L ${roundCoord(x1)} ${roundCoord(y1)} A ${r} ${r} 0 ${largeArc} 1 ${roundCoord(x2)} ${roundCoord(y2)} Z`
}

function getWedgeFill(checkIn: TodayItemDTO["todayCheckIn"]): string {
  if (checkIn?.status === "REST") return "hsl(var(--state-rest))"
  if (checkIn?.status === "LAPSED" || checkIn?.status === "SKIPPED") {
    return "hsl(var(--state-lapsed))"
  }
  if (checkIn?.actualEnergy === "LOW") return "hsl(var(--state-micro))"
  return "hsl(var(--state-complete))"
}

interface WeeklyProgressStripProps {
  habitItems: TodayItemDTO[]
  dateStr?: string
  isCelebrationFused: boolean
  isRestDay: boolean
  className?: string
}

export function WeeklyProgressStrip({
  habitItems,
  dateStr,
  isCelebrationFused,
  isRestDay,
  className,
}: WeeklyProgressStripProps) {
  const { dict, format, locale } = useI18n()
  const weekCopy = dict.dashboard.compass.week
  const heatmapCopy = dict.insights.activityHistory.heatmap
  const effectiveToday = dateStr || getBrowserToday()
  const weekDates = React.useMemo(
    () => getCalendarWeekDates(effectiveToday),
    [effectiveToday]
  )
  const labels = locale === "zh" ? WEEKDAY_SHORT_ZH : WEEKDAY_SHORT_EN
  const totalHabits = habitItems.length

  const days = weekDates.map((date) => {
    const isToday = date === effectiveToday
    const isFuture = date > effectiveToday
    const counts = { completed: 0, micro: 0, rest: 0, lapsed: 0, skipped: 0 }
    if (!isFuture) {
      for (const item of habitItems) {
        const entry = isToday
          ? item.todayCheckIn
          : item.recent7Days?.find((day) => day.date === date)
        switch (entry?.status) {
          case "COMPLETED":
            counts[entry.actualEnergy === "LOW" ? "micro" : "completed"]++
            break
          case "KEPT":
            counts.completed++
            break
          case "REST":
            counts.rest++
            break
          case "LAPSED":
            counts.lapsed++
            break
          case "SKIPPED":
            counts.skipped++
            break
        }
      }
    }
    const statuses = Object.keys(counts).flatMap((key) => {
      const status = key as keyof typeof counts
      return counts[status]
        ? [format(weekCopy[status], { count: counts[status] })]
        : []
    })
    const dayLabel = formatLocalizedDate(date, locale, {
      weekday: "long",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })
    const summary = isFuture
      ? heatmapCopy.statusUpcoming
      : statuses.join(locale === "zh" ? "、" : ", ") || heatmapCopy.legendEmpty
    return {
      date,
      isToday,
      isFuture,
      counts,
      description: `${dayLabel} · ${summary}`,
    }
  })
  const summaryLabel = [
    weekCopy.label,
    ...days.map((day) => day.description),
  ].join(locale === "zh" ? "。 " : ". ")

  return (
    <div
      role="img"
      aria-label={summaryLabel}
      className={cn("grid w-full grid-cols-7 gap-1 sm:gap-1.5", className)}
    >
      {days.map(({ date, isToday, isFuture, counts, description }, index) => {
        const dayLabel = labels[index]

        if (isToday) {
          return (
            <div
              key={date}
              title={description}
              className="flex flex-col items-center gap-1.5"
              aria-hidden="true"
            >
              <span className="text-xs font-semibold leading-none text-foreground">
                {dayLabel}
              </span>
              <div
                data-today-circle="true"
                className={cn(
                  "mx-auto flex aspect-square w-full max-w-6 items-center justify-center rounded-full p-0.5 ring-[1.5px] ring-foreground/90 transition-shadow duration-300 motion-reduce:transition-none sm:max-w-7",
                  isCelebrationFused &&
                    (isRestDay
                      ? "ring-state-rest"
                      : "ring-state-complete-solid")
                )}
              >
                <TodaySegmentedCircle
                  habitItems={habitItems}
                  isCelebrationFused={isCelebrationFused}
                  isRestDay={isRestDay}
                />
              </div>
            </div>
          )
        }

        const completedCount = counts.completed + counts.micro
        const restCount = counts.rest
        const positiveTotal = completedCount + restCount
        const allDonePast =
          !isFuture && totalHabits > 0 && positiveTotal >= totalHabits
        const allRestPast =
          !isFuture && totalHabits > 0 && restCount >= totalHabits
        const partialPast =
          !isFuture && totalHabits > 0 && positiveTotal > 0 && !allDonePast

        return (
          <div
            key={date}
            title={description}
            className="flex flex-col items-center gap-1.5"
            aria-hidden="true"
          >
            <span className="text-xs font-medium leading-none text-muted-foreground">
              {dayLabel}
            </span>
            <div className="mx-auto flex aspect-square w-full max-w-6 items-center justify-center p-0.5 sm:max-w-7">
              {allRestPast ? (
                <div className="flex aspect-square w-full items-center justify-center rounded-full bg-state-rest/20 text-state-rest-ink">
                  <Icons.rest className="h-1/2 w-1/2 max-w-3.5" />
                </div>
              ) : allDonePast ? (
                <div
                  className={cn(
                    "flex aspect-square w-full items-center justify-center rounded-full",
                    counts.completed === 0
                      ? "bg-state-micro text-state-micro-foreground"
                      : "bg-state-complete text-state-complete-foreground"
                  )}
                >
                  <Icons.check className="h-1/2 w-1/2 max-w-4 stroke-[2.5]" />
                </div>
              ) : partialPast ? (
                <svg
                  viewBox="0 0 40 40"
                  className="aspect-square w-full"
                  aria-hidden="true"
                >
                  <circle cx="20" cy="20" r="19" className="fill-muted/75" />
                  {positiveTotal > 0 && (
                    <path
                      d={createWedgePath(
                        20,
                        20,
                        19,
                        -Math.PI / 2,
                        -Math.PI / 2 +
                          (Math.min(positiveTotal, totalHabits) / totalHabits) *
                            2 *
                            Math.PI
                      )}
                      fill={
                        counts.completed > 0
                          ? "hsl(var(--state-complete))"
                          : counts.micro > 0
                            ? "hsl(var(--state-micro))"
                            : "hsl(var(--state-rest))"
                      }
                      fillOpacity={0.85}
                    />
                  )}
                </svg>
              ) : (
                <div
                  className={cn(
                    "aspect-square w-full rounded-full",
                    counts.lapsed || counts.skipped
                      ? "border border-muted-foreground/70 bg-muted"
                      : isFuture
                        ? "border border-dashed border-border"
                        : "bg-muted/80"
                  )}
                />
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function TodaySegmentedCircle({
  habitItems,
  isCelebrationFused,
  isRestDay,
}: {
  habitItems: TodayItemDTO[]
  isCelebrationFused: boolean
  isRestDay: boolean
}) {
  const total = habitItems.length

  if (isCelebrationFused && total > 0) {
    return (
      <div
        data-today-fused="true"
        className={cn(
          "flex aspect-square w-full items-center justify-center rounded-full transition-colors duration-200",
          isRestDay
            ? "bg-state-rest text-state-rest-foreground"
            : "bg-state-complete text-state-complete-foreground"
        )}
      >
        {isRestDay ? (
          <Icons.rest className="animate-check-spring h-1/2 w-1/2 max-w-4" />
        ) : (
          <Icons.check className="animate-check-spring h-1/2 w-1/2 max-w-4 stroke-[2.5]" />
        )}
      </div>
    )
  }

  if (total === 0) {
    return <div className="aspect-square w-full rounded-full bg-muted/75" />
  }

  if (total > 8) {
    const completedCount = habitItems.filter(isHabitCompleteForToday).length
    const radius = 15
    const circumference = 2 * Math.PI * radius
    const ratio = completedCount / total
    const dashOffset = circumference * (1 - ratio)
    return (
      <svg
        viewBox="0 0 40 40"
        className="aspect-square w-full -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          strokeWidth="4.5"
          className="stroke-muted"
        />
        {completedCount > 0 && (
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            strokeWidth="4.5"
            strokeLinecap="round"
            stroke={
              isRestDay
                ? "hsl(var(--state-rest))"
                : "hsl(var(--state-complete))"
            }
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-150 ease-out motion-reduce:transition-none"
          />
        )}
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 40 40"
      className="aspect-square w-full"
      aria-hidden="true"
    >
      <circle cx="20" cy="20" r="19" className="fill-muted/75" />
      {habitItems.map((item, idx) => {
        if (!isHabitCompleteForToday(item)) return null
        const fill = getWedgeFill(item.todayCheckIn)
        if (total === 1) {
          return (
            <circle
              key={`${item.id}-${idx}`}
              cx="20"
              cy="20"
              r="19"
              fill={fill}
              style={{ transformOrigin: "20px 20px" }}
              className="animate-wedge-bloom"
            />
          )
        }
        const startAngle = -Math.PI / 2 + (idx * 2 * Math.PI) / total
        const endAngle = -Math.PI / 2 + ((idx + 1) * 2 * Math.PI) / total
        return (
          <path
            key={`${item.id}-${idx}`}
            d={createWedgePath(20, 20, 19, startAngle, endAngle)}
            fill={fill}
            style={{ transformOrigin: "20px 20px" }}
            className="animate-wedge-bloom"
          />
        )
      })}
      {total >= 2 &&
        habitItems.map((item, idx) => {
          const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / total
          const x = 20 + 19.5 * Math.cos(angle)
          const y = 20 + 19.5 * Math.sin(angle)
          return (
            <line
              key={`div-${item.id}-${idx}`}
              x1="20"
              y1="20"
              x2={roundCoord(x)}
              y2={roundCoord(y)}
              stroke="hsl(var(--card))"
              strokeWidth="1.6"
            />
          )
        })}
    </svg>
  )
}
