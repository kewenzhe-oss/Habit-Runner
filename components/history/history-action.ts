import type { HistoryActionDetail } from "@/lib/api/history"
import { formatLocalizedUnit, type Dictionaries, type Locale } from "@/lib/i18n"

type HeatmapCopy = Dictionaries["insights"]["activityHistory"]["heatmap"]

export function formatHistoryAction(
  action: HistoryActionDetail,
  copy: HeatmapCopy,
  locale: Locale
) {
  const statusLabels = {
    KEPT: copy.actionStatusKept,
    LAPSED: copy.actionStatusLapsed,
    REST: copy.actionStatusRest,
    SKIPPED: copy.actionStatusSkipped,
    COMPLETED:
      action.actualEnergy === "LOW"
        ? copy.legendLow
        : copy.actionStatusCompleted,
  }
  const status = statusLabels[action.status]
  if (action.actualAmount == null || !action.unitLabel) return status
  const unit = formatLocalizedUnit(
    action.actualAmount,
    action.unitLabel,
    locale
  )
  return `${action.actualAmount} ${unit} · ${status}`
}
