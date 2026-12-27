"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { ItemDetailDTO, Layer } from "@/types"

import { LAYERS } from "@/config/layers"
import { ItemTrendData } from "@/lib/api/trends"
import { categoryLabel as localizeCategory } from "@/lib/category-label"
import {
  calendarDaysInclusive,
  createdAtCalendarDate,
  formatDateInTimeZone,
} from "@/lib/domain/date"
import {
  formatLocalizedDate,
  formatStructuredCheckInAction,
  useI18n,
} from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { getSafeExternalUrl } from "@/lib/validations/common"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Icons } from "@/components/icons"
import { DualStreakCard } from "@/components/items/dual-streak-card"
import { TodoDetailView } from "@/components/items/todo-detail-view"
import { DashboardHeader } from "@/components/pages/dashboard/dashboard-header"

const HabitTrendChart = dynamic(
  () =>
    import("@/components/items/habit-trend-chart").then(
      (mod) => mod.HabitTrendChart
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 animate-pulse rounded-lg border bg-muted/20" />
    ),
  }
)

function LazyHabitTrendChart({ initialData }: { initialData: ItemTrendData }) {
  const [shouldLoad, setShouldLoad] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      setShouldLoad(true)
      return
    }
    const node = containerRef.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        setShouldLoad(true)
        observer.disconnect()
      },
      { rootMargin: "320px 0px" }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={containerRef}>
      {shouldLoad ? (
        <HabitTrendChart initialData={initialData} />
      ) : (
        <div
          className="h-64 rounded-lg border bg-muted/20"
          aria-hidden="true"
        />
      )}
    </div>
  )
}

interface ItemDetailViewProps {
  item: ItemDetailDTO
  streaks: {
    actionStreak: number
    rhythmStreak: number
    longestActionStreak: number
    maintainedDays: number
  }
  initialTrendData: ItemTrendData | null
  todayStr?: string
  timeZone?: string
}

export function ItemDetailView({
  item,
  streaks,
  initialTrendData,
  todayStr,
  timeZone = "UTC",
}: ItemDetailViewProps) {
  const { dict, locale, format } = useI18n()
  const detailDict = dict.item.detail

  // 1. Branch: If TODO, render dedicated TodoDetailView
  if (item.type === "TODO") {
    return (
      <TodoDetailView item={item} todayStr={todayStr} timeZone={timeZone} />
    )
  }

  const layerInfo = LAYERS[item.layer as Layer] || LAYERS.BODY
  const categoryLabel =
    (item.category && item.customCategory === item.category.name
      ? localizeCategory(item.category, locale)
      : item.customCategory) ||
    (locale === "zh" ? layerInfo.zhLabel : layerInfo.label)
  const totalCheckInsCount =
    item._count?.checkIns ??
    item.checkIns?.filter(
      (c) =>
        c.status === "COMPLETED" || c.status === "KEPT" || c.status === "REST"
    ).length ??
    0
  const trackingToday = todayStr || formatDateInTimeZone(new Date(), timeZone)
  const daysSinceCreation = Math.max(
    1,
    calendarDaysInclusive(
      createdAtCalendarDate(item.createdAt, timeZone),
      trackingToday
    )
  )

  const highPreset = item.actionPresets?.find((p) => p.energyLevel === "HIGH")
  const normalPreset = item.actionPresets?.find(
    (p) => p.energyLevel === "NORMAL"
  )
  const lowPreset = item.actionPresets?.find((p) => p.energyLevel === "LOW")

  return (
    <div className="space-y-6">
      {/* Top header */}
      <DashboardHeader
        heading={item.title}
        text={item.whyPrompt || dict.item.detail.defaultWhy}
      >
        <div className="flex items-center gap-2">
          <Link
            href={`/items/${item.id}/edit`}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "gap-1.5 font-medium shadow-sm"
            )}
          >
            <Icons.settings className="h-3.5 w-3.5" />
            <span>{detailDict.configureButton}</span>
          </Link>
        </div>
      </DashboardHeader>

      {/* Milestone and category bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3.5 text-ui-meta">
        <div className="flex flex-wrap items-center gap-2.5">
          {categoryLabel && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
              style={{
                borderColor: `${layerInfo.color}40`,
                backgroundColor: `${layerInfo.color}15`,
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: layerInfo.color }}
              />
              <span>{categoryLabel}</span>
            </span>
          )}
          <span className="text-muted-foreground">
            {format(detailDict.started, {
              date: formatLocalizedDate(
                formatDateInTimeZone(item.createdAt, timeZone),
                locale
              ),
            })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold tabular-nums text-foreground">
          <span>
            {format(detailDict.trackingDays, {
              count: daysSinceCreation,
              s: daysSinceCreation === 1 ? "" : "s",
            })}
          </span>
          <span className="text-muted-foreground">·</span>
          <span>
            {format(detailDict.totalCheckIns, {
              count: totalCheckInsCount,
              s: totalCheckInsCount === 1 ? "" : "s",
            })}
          </span>
        </div>
      </div>

      {/* Action blueprint */}
      {item.type === "HABIT" && (
        <Card className="overflow-hidden border-border/80">
          <CardHeader className="bg-muted/15 pb-3">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0 space-y-1">
                <h2 className="text-ui-section font-semibold">
                  <span className="inline-flex items-center gap-2">
                    <Icons.habit
                      aria-hidden="true"
                      className="h-4 w-4 text-primary"
                    />
                    {detailDict.blueprint.title}
                  </span>
                </h2>
                <p className="max-w-prose text-ui-body text-muted-foreground">
                  {detailDict.blueprint.description}
                </p>
              </div>
              <Link
                href={`/items/${item.id}/edit`}
                className="inline-flex min-h-11 items-center text-ui-meta font-medium text-primary hover:underline"
              >
                {detailDict.blueprint.adjust}
              </Link>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))]">
              {/* High energy */}
              <div className="space-y-1.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <Icons.fire className="h-3 w-3" />
                    <span>{detailDict.blueprint.highLabel}</span>
                  </span>
                  <span className="text-ui-meta text-muted-foreground">
                    {detailDict.blueprint.highContext}
                  </span>
                </div>
                <p className="text-ui-body font-semibold text-foreground">
                  {highPreset?.actionText || detailDict.blueprint.highEmpty}
                </p>
                <p className="text-ui-body text-muted-foreground">
                  {detailDict.blueprint.highDescription}
                </p>
              </div>

              {/* Normal energy */}
              <div className="space-y-1.5 rounded-xl border border-border/80 bg-muted/20 p-3.5 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-ui-body font-semibold text-foreground">
                    <Icons.normalEnergy className="h-3 w-3 text-emerald-600" />
                    <span>{detailDict.blueprint.normalLabel}</span>
                  </span>
                  <span className="text-ui-meta text-muted-foreground">
                    {detailDict.blueprint.normalContext}
                  </span>
                </div>
                <p className="text-ui-body font-semibold text-foreground">
                  {normalPreset?.actionText || detailDict.blueprint.normalEmpty}
                </p>
                <p className="text-ui-body text-muted-foreground">
                  {detailDict.blueprint.normalDescription}
                </p>
              </div>

              {/* Low energy */}
              <div className="space-y-1.5 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                    <Icons.lowEnergy className="h-3 w-3" />
                    <span>{detailDict.blueprint.lowLabel}</span>
                  </span>
                  <span className="text-ui-meta text-amber-800 dark:text-amber-300">
                    {detailDict.blueprint.lowContext}
                  </span>
                </div>
                <p className="text-ui-body font-semibold text-foreground">
                  {lowPreset?.actionText || detailDict.blueprint.lowEmpty}
                </p>
                <p className="text-ui-body text-muted-foreground">
                  {detailDict.blueprint.lowDescription}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Streak cards */}
      <DualStreakCard
        actionStreak={streaks.actionStreak}
        rhythmStreak={streaks.rhythmStreak}
        longestActionStreak={streaks.longestActionStreak}
        maintainedDays={streaks.maintainedDays}
        type={item.type}
      />

      {/* Trend chart and heatmap */}
      {initialTrendData && (
        <LazyHabitTrendChart initialData={initialTrendData} />
      )}

      {/* Tool links */}
      {item.toolLinks.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="text-ui-section font-semibold">
              {detailDict.connectedToolsTitle}
            </h2>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2.5">
              {item.toolLinks.map((tool) => {
                const safeUrl = getSafeExternalUrl(tool.url)
                if (!safeUrl) return null
                return (
                  <a
                    key={tool.id}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-2 text-xs font-medium text-primary shadow-sm hover:bg-muted"
                  >
                    <span>{tool.title}</span>
                    <Icons.externalLink className="h-3 w-3" />
                  </a>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Habit footprint and flow journal */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h2 className="min-w-0 text-ui-section font-semibold">
                <span className="inline-flex items-center gap-2">
                  <Icons.sparkles
                    aria-hidden="true"
                    className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                  />
                  {detailDict.journal.title}
                </span>
              </h2>
              <span className="shrink-0 whitespace-nowrap rounded-full border bg-muted/40 px-2.5 py-0.5 text-xs font-bold text-muted-foreground">
                {format(detailDict.recordCount, {
                  count: item._count?.checkIns ?? item.checkIns?.length ?? 0,
                  s:
                    (item._count?.checkIns ?? item.checkIns?.length ?? 0) === 1
                      ? ""
                      : "s",
                })}
              </span>
            </div>
            <p className="min-w-0 text-ui-body text-muted-foreground">
              {detailDict.journal.description}
            </p>
          </div>
        </CardHeader>
        <CardContent className="pt-2">
          {!item.checkIns || item.checkIns.length === 0 ? (
            <div className="flex flex-col items-center justify-center space-y-2 py-8 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted/50 text-muted-foreground">
                <Icons.sparkles className="h-5 w-5" />
              </div>
              <p className="text-ui-body font-medium text-foreground">
                {detailDict.journal.emptyTitle}
              </p>
              <p className="max-w-prose text-ui-body text-muted-foreground">
                {detailDict.journal.emptyDescription}
              </p>
            </div>
          ) : (
            <div className="relative ml-2 space-y-4 border-l-2 border-border/80 pl-4 pt-1 sm:ml-4 sm:pl-6">
              {item.checkIns.slice(0, 30).map((c) => (
                <div key={c.id} className="group relative">
                  {/* Timeline node */}
                  <span
                    className={cn(
                      "absolute -left-[23px] top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 bg-background shadow-sm sm:-left-[31px] sm:h-5 sm:w-5",
                      c.status === "REST"
                        ? "border-purple-500 text-purple-600"
                        : c.actualEnergy === "HIGH"
                          ? "border-emerald-600 text-emerald-600"
                          : c.actualEnergy === "LOW"
                            ? "border-amber-500 text-amber-600"
                            : "border-emerald-500 text-emerald-500"
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        c.status === "REST"
                          ? "bg-purple-500"
                          : c.actualEnergy === "HIGH"
                            ? "bg-emerald-600"
                            : c.actualEnergy === "LOW"
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                      )}
                    />
                  </span>

                  {/* Check-in entry */}
                  <div className="space-y-2 rounded-xl border border-border/70 bg-card/60 p-3.5 text-ui-meta shadow-sm transition-colors hover:border-border hover:bg-muted/15">
                    {/* Date, energy, and action */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {formatLocalizedDate(c.date, locale)}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-xs font-semibold",
                            c.status === "REST"
                              ? "border-purple-200 bg-purple-100 text-purple-800 dark:border-purple-800 dark:bg-purple-950/70 dark:text-purple-300"
                              : c.actualEnergy === "HIGH"
                                ? "border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                                : c.actualEnergy === "LOW"
                                  ? "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                                  : "border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                          )}
                        >
                          {c.status === "REST"
                            ? detailDict.energyRest
                            : c.actualEnergy === "HIGH"
                              ? detailDict.energyHigh
                              : c.actualEnergy === "LOW"
                                ? detailDict.energyLow
                                : detailDict.energyNormal}
                        </span>
                      </div>
                      {formatStructuredCheckInAction(
                        c,
                        item.unitLabel,
                        locale,
                        c.actionText
                      ) && (
                        <span className="text-ui-body font-medium text-foreground [overflow-wrap:anywhere]">
                          {formatStructuredCheckInAction(
                            c,
                            item.unitLabel,
                            locale,
                            c.actionText
                          )}
                        </span>
                      )}
                    </div>

                    {/* Reflection and notes */}
                    {c.notes && (
                      <blockquote className="rounded-lg bg-muted/30 px-3 py-2 text-ui-body text-muted-foreground [overflow-wrap:anywhere]">
                        “{c.notes}”
                      </blockquote>
                    )}

                    {/* Next intent */}
                    {c.nextIntent && (
                      <div className="flex items-start gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1.5 text-ui-body font-medium text-emerald-800 [overflow-wrap:anywhere] dark:text-emerald-300">
                        <Icons.sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          <strong>{detailDict.nextIntentLabel}</strong>
                          {c.nextIntent}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
