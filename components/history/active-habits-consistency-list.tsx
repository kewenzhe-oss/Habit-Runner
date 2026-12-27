"use client"

import * as React from "react"
import Link from "next/link"

import { HistoryItemSummary } from "@/lib/api/history"
import { formatLocalizedDate, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Icons } from "@/components/icons"

interface ActiveHabitsConsistencyListProps {
  items: HistoryItemSummary[]
}

const WEEKDAY_SHORT_ZH = ["一", "二", "三", "四", "五", "六", "日"]
const WEEKDAY_SHORT_EN = ["M", "T", "W", "T", "F", "S", "S"]

function ThisWeekTraceBar({
  days,
}: {
  days: HistoryItemSummary["recent7Days"]
}) {
  const { dict, locale } = useI18n()
  if (!days || days.length === 0) return null
  const labels = locale === "zh" ? WEEKDAY_SHORT_ZH : WEEKDAY_SHORT_EN
  const traceCopy = dict.insights.activityHistory.activeItems
  const descriptions = days.map((day) => {
    const dateLabel = formatLocalizedDate(day.date, locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })
    const status =
      day.status === "COMPLETED"
        ? day.actualEnergy === "LOW"
          ? traceCopy.traceMicro
          : day.actualEnergy === "HIGH"
            ? traceCopy.traceHigh
            : traceCopy.traceCompleted
        : day.status === "KEPT"
          ? traceCopy.traceKept
          : day.status === "REST"
            ? traceCopy.traceRest
            : day.status === "LAPSED"
              ? traceCopy.traceLapsed
              : day.status === "SKIPPED"
                ? traceCopy.traceSkipped
                : day.isToday
                  ? traceCopy.traceTodayPending
                  : day.isFuture
                    ? traceCopy.traceUpcoming
                    : traceCopy.traceNone
    return `${dateLabel} · ${status}`
  })

  return (
    <div
      role="img"
      aria-label={`${traceCopy.traceLabel}. ${descriptions.join(". ")}`}
      className="flex items-center gap-1.5"
    >
      {days.map((day, idx) => {
        const isToday = Boolean(day.isToday)
        const isFuture = Boolean(day.isFuture)
        const label = labels[idx] || ""

        let dotClass = "bg-muted-foreground/20"
        let statusTitle = `${day.date} (${label})`

        if (day.status === "COMPLETED" || day.status === "KEPT") {
          dotClass =
            day.actualEnergy === "HIGH"
              ? "bg-state-complete-solid"
              : day.actualEnergy === "LOW"
                ? "bg-state-micro"
                : "bg-state-complete"
          statusTitle += `: ${locale === "zh" ? "已完成" : "Done"}`
        } else if (day.status === "REST") {
          dotClass = "bg-state-rest"
          statusTitle += `: ${locale === "zh" ? "休整" : "Rest"}`
        } else if (day.status === "LAPSED") {
          dotClass = "bg-muted-foreground/55"
          statusTitle += `: ${locale === "zh" ? "中断" : "Lapsed"}`
        } else if (isToday) {
          dotClass =
            "border border-dashed border-primary/70 bg-primary/10 animate-pulse"
          statusTitle += `: ${locale === "zh" ? "今日待打卡" : "Today pending"}`
        } else if (isFuture) {
          dotClass = "border border-dashed border-muted-foreground/20"
          statusTitle += `: ${locale === "zh" ? "未到来" : "Upcoming"}`
        }

        return (
          <div
            key={day.date}
            title={statusTitle}
            aria-hidden="true"
            className="flex flex-col items-center gap-0.5"
          >
            <span
              className={cn(
                "text-xs leading-tight",
                isToday ? "font-bold text-primary" : "text-muted-foreground"
              )}
            >
              {label}
            </span>
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full transition-all",
                dotClass,
                isToday && "h-2 w-2"
              )}
            />
          </div>
        )
      })}
    </div>
  )
}

export function ActiveHabitsConsistencyList({
  items,
}: ActiveHabitsConsistencyListProps) {
  const { dict, locale, format } = useI18n()
  const listDict = dict.insights.activityHistory.activeItems

  return (
    <section className="space-y-3">
      <div className="space-y-0.5">
        <div className="flex items-center gap-2">
          <Icons.fire className="h-4 w-4 text-amber-500/80" />
          <h2 className="text-ui-section font-semibold text-foreground">
            {listDict.title}
          </h2>
        </div>
        <p className="text-ui-body text-muted-foreground">
          {listDict.description}
        </p>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed py-8 text-center text-ui-body text-muted-foreground">
          <p>{listDict.empty}</p>
        </div>
      ) : (
        <div className="divide-y divide-border/40 rounded-xl border border-border/50 bg-card">
          {items.map((item) => {
            const streakCount =
              item.type === "QUIT_HABIT"
                ? item.maintainedDays
                : item.rhythmStreak

            return (
              <Link
                key={item.id}
                href={`/items/${item.id}`}
                className="group flex flex-col justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center"
              >
                {/* Left: Color Bar + Title */}
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className="h-6 w-0.5 shrink-0 rounded-full opacity-60 transition-opacity group-hover:opacity-90"
                    style={{ backgroundColor: item.colorCode || "#10B981" }}
                  />

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="text-ui-body font-medium text-foreground transition-colors [overflow-wrap:anywhere] group-hover:text-primary">
                        {item.title}
                      </span>
                      {item.type !== "TODO" && streakCount > 0 && (
                        <span className="text-ui-meta tabular-nums text-muted-foreground">
                          {streakCount}
                          {locale === "zh" ? "天" : "d"}
                        </span>
                      )}
                    </div>
                    <p className="text-ui-meta tabular-nums text-muted-foreground">
                      {format(listDict.totalCompleted, {
                        count: item.totalCompletedCount,
                        s: item.totalCompletedCount === 1 ? "" : "s",
                      })}
                    </p>
                  </div>
                </div>

                {/* Right: 7-Day Mini Dots + Arrow */}
                <div className="flex shrink-0 items-center gap-3 text-xs sm:gap-4">
                  {item.type !== "TODO" && (
                    <ThisWeekTraceBar days={item.recent7Days} />
                  )}

                  <Icons.next className="h-4 w-4 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}
