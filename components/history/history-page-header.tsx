"use client"

import { useI18n } from "@/lib/i18n"

export function HistoryPageHeader() {
  const { dict } = useI18n()
  const historyDict = dict.insights.activityHistory

  return (
    <div className="space-y-1">
      <h1 className="text-ui-page font-bold tracking-tight text-foreground">
        {historyDict.headerTitle}
      </h1>
      <p className="text-ui-body text-muted-foreground">
        {historyDict.headerSubtitle}
      </p>
    </div>
  )
}
