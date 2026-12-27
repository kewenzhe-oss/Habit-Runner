"use client"

import * as React from "react"

import { formatLocalizedNumber, formatLocalizedUnit, useI18n } from "@/lib/i18n"
import { Icons } from "@/components/icons"

interface ActivityOverviewStatsProps {
  overview: {
    totalCheckIns: number
    activeDaysCount: number
    maxCurrentStreak: number
    activeHabitsCount?: number
  }
}

export function ActivityOverviewStats({
  overview,
}: ActivityOverviewStatsProps) {
  const { dict, locale } = useI18n()
  const statsDict = dict.insights.activityHistory.stats
  const stats = [
    {
      label: statsDict.totalCheckIns,
      value: overview.totalCheckIns,
      unit: "次",
      icon: Icons.check,
    },
    {
      label: statsDict.activeDays,
      value: overview.activeDaysCount,
      unit: "天",
      icon: Icons.calendar,
    },
    {
      label: statsDict.bestStreak,
      value: overview.maxCurrentStreak,
      unit: "天",
      icon: Icons.fire,
    },
  ]

  return (
    <div className="rounded-xl border border-border/50 bg-card p-2 [container:history-stats/inline-size]">
      <dl className="history-stats">
        {stats.map(({ label, value, unit, icon: Icon }) => (
          <div key={label} className="history-stat min-w-0 gap-x-2 gap-y-1 p-2">
            <dt className="flex items-center gap-1.5 text-ui-meta font-medium text-muted-foreground">
              <Icon
                className="hidden h-4 w-4 shrink-0 sm:block"
                aria-hidden="true"
              />
              {label}
            </dt>
            <dd className="flex min-w-0 flex-wrap items-baseline gap-x-1">
              <span className="text-ui-title font-semibold tabular-nums [overflow-wrap:anywhere]">
                {formatLocalizedNumber(value, locale)}
              </span>
              <span className="text-ui-meta text-muted-foreground">
                {formatLocalizedUnit(value, unit, locale)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
