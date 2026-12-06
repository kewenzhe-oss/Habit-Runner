"use client"

import * as React from "react"
import { TodayItemDTO } from "@/types"

import { formatDateInTimeZone, getCalendarWeekDates } from "@/lib/domain/date"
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

function getWedgeFill(status: string | undefined): string {
  if (status === "REST") return "#7C3AED"
  if (status === "LAPSED" || status === "SKIPPED") return "#94A3B8"
  return "#16A34A"
}

interface WeeklyProgressStripProps {
  habitItems: TodayItemDTO[]
  dateStr?: string
  locale: string
  pendingLandIds?: Set<string>
  isCelebrationFused: boolean
  isRestDay: boolean
  todayCircleRef?: React.Ref<HTMLDivElement>
}

export function WeeklyProgressStrip({
  habitItems,
  dateStr,
  locale,
  pendingLandIds,
  isCelebrationFused,
  isRestDay,
  todayCircleRef,
}: WeeklyProgressStripProps) {
  const effectiveToday = dateStr || formatDateInTimeZone()
  const weekDates = React.useMemo(
    () => getCalendarWeekDates(effectiveToday),
    [effectiveToday]
  )
  const labels = locale === "zh" ? WEEKDAY_SHORT_ZH : WEEKDAY_SHORT_EN
  const totalHabits = habitItems.length

  const summaryLabel = React.useMemo(() => {
    const doneCount = habitItems.filter(
      (item) => Boolean(item.todayCheckIn) && !pendingLandIds?.has(item.id)
    ).length
    if (locale === "zh") {
      return `本周进度，今日已完成 ${doneCount}/${totalHabits}`
    }
    return `Weekly progress, ${doneCount} of ${totalHabits} done today`
  }, [habitItems, locale, pendingLandIds, totalHabits])

  return (
    <div
      role="img"
      aria-label={summaryLabel}
      className="grid grid-cols-7 gap-1.5 sm:gap-2"
    >
      {weekDates.map((d, index) => {
        const isToday = d === effectiveToday
        const isFuture = d > effectiveToday
        const dayLabel = labels[index]

        if (isToday) {
          return (
            <div
              key={d}
              className="flex flex-col items-center gap-1.5"
              aria-hidden="true"
            >
              <span className="text-[11px] font-semibold leading-none text-foreground">
                {dayLabel}
              </span>
              <div
                ref={todayCircleRef}
                data-today-circle="true"
                className={cn(
                  "flex items-center justify-center rounded-full p-[2.5px] ring-[1.75px] ring-foreground/90 transition-transform duration-300",
                  isCelebrationFused && "ring-foreground"
                )}
              >
                <TodaySegmentedCircle
                  habitItems={habitItems}
                  pendingLandIds={pendingLandIds}
                  isCelebrationFused={isCelebrationFused}
                  isRestDay={isRestDay}
                />
              </div>
            </div>
          )
        }

        // Past or future day summary
        let completedCount = 0
        let restCount = 0
        let lapsedCount = 0
        for (const item of habitItems) {
          const entry = item.recent7Days?.find((day) => day.date === d)
          if (!entry?.status) continue
          if (entry.status === "COMPLETED" || entry.status === "KEPT") {
            completedCount++
          } else if (entry.status === "REST") {
            restCount++
          } else if (entry.status === "LAPSED" || entry.status === "SKIPPED") {
            lapsedCount++
          }
        }

        const positiveTotal = completedCount + restCount
        const allDonePast =
          !isFuture && totalHabits > 0 && positiveTotal >= totalHabits
        const allRestPast =
          !isFuture && totalHabits > 0 && restCount >= totalHabits
        const partialPast =
          !isFuture &&
          totalHabits > 0 &&
          positiveTotal + lapsedCount > 0 &&
          !allDonePast

        return (
          <div
            key={d}
            className="flex flex-col items-center gap-1.5"
            aria-hidden="true"
          >
            <span className="text-[11px] font-medium leading-none text-muted-foreground">
              {dayLabel}
            </span>
            <div className="flex h-[37px] w-[37px] items-center justify-center sm:h-[41px] sm:w-[41px]">
              {allRestPast ? (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-500/20 text-violet-700 dark:bg-violet-500/25 dark:text-violet-300 sm:h-9 sm:w-9">
                  <Icons.rest className="h-3.5 w-3.5" />
                </div>
              ) : allDonePast ? (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#16A34A] text-white sm:h-9 sm:w-9">
                  <Icons.check className="h-4 w-4 stroke-[2.5]" />
                </div>
              ) : partialPast ? (
                <svg
                  viewBox="0 0 40 40"
                  className="h-8 w-8 sm:h-9 sm:w-9"
                  aria-hidden="true"
                >
                  <circle
                    cx="20"
                    cy="20"
                    r="19"
                    className="fill-muted/75"
                  />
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
                      fill={completedCount > 0 ? "#16A34A" : "#7C3AED"}
                      fillOpacity={0.85}
                    />
                  )}
                </svg>
              ) : (
                <div
                  className={cn(
                    "h-8 w-8 rounded-full sm:h-9 sm:w-9",
                    isFuture ? "bg-muted/55" : "bg-muted/80"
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
  pendingLandIds,
  isCelebrationFused,
  isRestDay,
}: {
  habitItems: TodayItemDTO[]
  pendingLandIds?: Set<string>
  isCelebrationFused: boolean
  isRestDay: boolean
}) {
  const total = habitItems.length

  if (isCelebrationFused && total > 0) {
    return (
      <div
        data-today-fused="true"
        className={cn(
          "flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors duration-200 sm:h-9 sm:w-9",
          isRestDay ? "bg-violet-600" : "bg-[#16A34A]"
        )}
      >
        {isRestDay ? (
          <Icons.rest className="h-4 w-4 animate-check-spring" />
        ) : (
          <Icons.check className="h-4 w-4 animate-check-spring stroke-[2.5]" />
        )}
      </div>
    )
  }

  if (total === 0) {
    return (
      <div className="h-8 w-8 rounded-full bg-muted/75 sm:h-9 sm:w-9" />
    )
  }

  if (total > 8) {
    const completedCount = habitItems.filter(
      (item) => Boolean(item.todayCheckIn) && !pendingLandIds?.has(item.id)
    ).length
    const radius = 15
    const circumference = 2 * Math.PI * radius
    const ratio = completedCount / total
    const dashOffset = circumference * (1 - ratio)
    return (
      <svg
        viewBox="0 0 40 40"
        className="h-8 w-8 -rotate-90 sm:h-9 sm:w-9"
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
            stroke={isRestDay ? "#7C3AED" : "#16A34A"}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-300 ease-out"
          />
        )}
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 40 40"
      className="h-8 w-8 sm:h-9 sm:w-9"
      aria-hidden="true"
    >
      <circle cx="20" cy="20" r="19" className="fill-muted/75" />
      {habitItems.map((item, idx) => {
        const isLanded =
          Boolean(item.todayCheckIn) && !pendingLandIds?.has(item.id)
        if (!isLanded) return null
        const fill = getWedgeFill(item.todayCheckIn?.status)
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
