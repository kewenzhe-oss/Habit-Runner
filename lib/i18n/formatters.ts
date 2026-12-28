import { Locale } from "./index"

/**
 * Standard Locale-aware formatting utilities for habit-running
 */

const LOCALE_MAP: Record<Locale, string> = {
  zh: "zh-CN",
  en: "en-US",
}

/**
 * Format a calendar date string (YYYY-MM-DD) or Date object into localized human-readable string.
 */
export function formatLocalizedDate(
  dateInput: string | Date,
  locale: Locale = "zh",
  options?: Intl.DateTimeFormatOptions
): string {
  try {
    let date: Date
    if (typeof dateInput === "string") {
      const [year, month, day] = dateInput.split("-").map(Number)
      date = new Date(Date.UTC(year, (month || 1) - 1, day || 1, 12, 0, 0))
    } else {
      date = dateInput
    }

    const defaultOptions: Intl.DateTimeFormatOptions = options || {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }

    return new Intl.DateTimeFormat(
      LOCALE_MAP[locale] || "zh-CN",
      defaultOptions
    ).format(date)
  } catch {
    return String(dateInput)
  }
}

/**
 * Format a short month-day string (e.g. "8月28日" or "Aug 28").
 */
export function formatLocalizedMonthDay(
  dateInput: string | Date,
  locale: Locale = "zh"
): string {
  return formatLocalizedDate(dateInput, locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
}

/**
 * Format a date range string (e.g. "2026-08-22 至 2026-08-28" or "Aug 22 – Aug 28, 2026").
 */
export function formatLocalizedDateRange(
  fromStr: string,
  toStr: string,
  locale: Locale = "zh"
): string {
  try {
    if (locale === "zh") {
      return `${formatLocalizedDate(fromStr, "zh")} 至 ${formatLocalizedDate(toStr, "zh")}`
    }
    const fromParts = formatLocalizedDate(fromStr, "en", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })
    const toParts = formatLocalizedDate(toStr, "en", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    })
    return `${fromParts} – ${toParts}`
  } catch {
    return `${fromStr} - ${toStr}`
  }
}

/**
 * Format relative day difference (e.g. Today / Yesterday / Tomorrow / Localized Date)
 */
export function formatLocalizedRelativeDay(
  targetDateStr: string,
  todayStr: string,
  locale: Locale = "zh"
): string {
  if (targetDateStr === todayStr) {
    return locale === "zh" ? "今天" : "Today"
  }
  // calculate difference in days
  try {
    const [tY, tM, tD] = todayStr.split("-").map(Number)
    const [dY, dM, dD] = targetDateStr.split("-").map(Number)
    const today = Date.UTC(tY, tM - 1, tD)
    const target = Date.UTC(dY, dM - 1, dD)
    const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24))

    if (diffDays === -1) return locale === "zh" ? "昨天" : "Yesterday"
    if (diffDays === -2) return locale === "zh" ? "前天" : "2 days ago"
    if (diffDays === 1) return locale === "zh" ? "明天" : "Tomorrow"
  } catch {
    // fallback
  }

  return formatLocalizedMonthDay(targetDateStr, locale)
}

/**
 * Format localized numbers with standard separators.
 */
export function formatLocalizedNumber(
  value: number,
  locale: Locale = "zh",
  options?: Intl.NumberFormatOptions
): string {
  try {
    return new Intl.NumberFormat(LOCALE_MAP[locale] || "zh-CN", options).format(
      value
    )
  } catch {
    return String(value)
  }
}

/**
 * Format percentage (e.g. "85%").
 */
export function formatLocalizedPercent(value: number): string {
  return `${Math.round(value)}%`
}

/**
 * Map unit labels according to active locale (e.g. "分钟" -> "mins", "次" -> "times", "页" -> "pages", "组" -> "sets").
 */
const UNIT_TRANSLATIONS: Record<
  string,
  { zh: string; en: string; enPlural?: string }
> = {
  分钟: { zh: "分钟", en: "min", enPlural: "mins" },
  minute: { zh: "分钟", en: "min", enPlural: "mins" },
  minutes: { zh: "分钟", en: "min", enPlural: "mins" },
  min: { zh: "分钟", en: "min", enPlural: "mins" },
  mins: { zh: "分钟", en: "min", enPlural: "mins" },
  小时: { zh: "小时", en: "hr", enPlural: "hrs" },
  hour: { zh: "小时", en: "hr", enPlural: "hrs" },
  次: { zh: "次", en: "time", enPlural: "times" },
  time: { zh: "次", en: "time", enPlural: "times" },
  times: { zh: "次", en: "time", enPlural: "times" },
  个: { zh: "个", en: "count", enPlural: "counts" },
  item: { zh: "个", en: "item", enPlural: "items" },
  items: { zh: "个", en: "item", enPlural: "items" },
  页: { zh: "页", en: "page", enPlural: "pages" },
  page: { zh: "页", en: "page", enPlural: "pages" },
  pages: { zh: "页", en: "page", enPlural: "pages" },
  杯: { zh: "杯", en: "cup", enPlural: "cups" },
  cup: { zh: "杯", en: "cup", enPlural: "cups" },
  cups: { zh: "杯", en: "cup", enPlural: "cups" },
  组: { zh: "组", en: "set", enPlural: "sets" },
  set: { zh: "组", en: "set", enPlural: "sets" },
  sets: { zh: "组", en: "set", enPlural: "sets" },
  km: { zh: "公里", en: "km", enPlural: "km" },
  公里: { zh: "公里", en: "km", enPlural: "km" },
  千米: { zh: "公里", en: "km", enPlural: "km" },
  米: { zh: "米", en: "m", enPlural: "m" },
  天: { zh: "天", en: "day", enPlural: "days" },
  day: { zh: "天", en: "day", enPlural: "days" },
  days: { zh: "天", en: "day", enPlural: "days" },
}

export function formatLocalizedUnit(
  amount: number,
  unitLabel: string | null | undefined,
  locale: Locale = "zh"
): string {
  if (!unitLabel || !unitLabel.trim()) {
    return locale === "zh" ? "次" : amount === 1 ? "time" : "times"
  }
  const clean = unitLabel.trim()
  const mapping = UNIT_TRANSLATIONS[clean]
  if (mapping) {
    if (locale === "zh") return mapping.zh
    return amount === 1 ? mapping.en : mapping.enPlural || `${mapping.en}s`
  }
  return clean
}

/**
 * Format count of days with localized singular / plural suffixes.
 */
export function formatLocalizedDays(
  count: number,
  locale: Locale = "zh"
): string {
  if (locale === "zh") return `${count} 天`
  return `${count} ${count === 1 ? "day" : "days"}`
}

/**
 * Format count of times/occurrences with localized singular / plural suffixes.
 */
export function formatLocalizedTimes(
  count: number,
  locale: Locale = "zh"
): string {
  if (locale === "zh") return `${count} 次`
  return `${count} ${count === 1 ? "time" : "times"}`
}

const REST_REASON_TRANSLATIONS = [
  { zh: "身体不适", en: "Physical Fatigue / Recovery" },
  { zh: "时间冲突", en: "Time Conflict / Other Priority" },
  { zh: "情绪低落", en: "Low Mood / Depleted Energy" },
  { zh: "临时安排", en: "Unplanned Event" },
  { zh: "主动休整", en: "Intentional rest" },
] as const

const GENERIC_REST_REASONS = new Set([
  "主动休整",
  "主动休息",
  "有意识休整恢复",
  "今日有意识休整恢复",
  "Intentional rest",
  "Intentional Rest",
  "Intentional Rest & Recovery (Rest)",
  "Intentional Break / Unwinding",
  "Intentional rest and recovery",
])

export function formatLocalizedRestReason(
  reason: string,
  locale: Locale = "zh"
): string {
  const cleanReason = reason.trim()
  const preset = REST_REASON_TRANSLATIONS.find(
    (translation) =>
      translation.zh === cleanReason || translation.en === cleanReason
  )
  if (preset) return locale === "zh" ? preset.zh : preset.en
  if (GENERIC_REST_REASONS.has(cleanReason)) {
    return locale === "zh" ? "主动休整" : "Intentional rest"
  }
  return cleanReason
}

function localizeLegacyActionText(fallback: string, locale: Locale): string {
  const text = fallback.trim()
  if (!text) return text

  if (locale === "en") {
    const completed = text.match(/^已完成\s*[：:]\s*(.+)$/)
    if (completed) return `Completed: ${completed[1]}`
    const rest = text.match(/^今日休整\s*[：:]\s*(.+)$/)
    if (rest) {
      return `Intentional rest · ${formatLocalizedRestReason(rest[1], "en")}`
    }
    return text
  }

  const completed = text.match(/^Completed\s*[：:]\s*(.+)$/i)
  if (completed) return `已完成：${completed[1]}`
  const rest = text.match(/^Rest day\s*[：:]\s*(.+)$/i)
  if (rest) {
    return `主动休整 · ${formatLocalizedRestReason(rest[1], "zh")}`
  }
  return text
}

export function formatStructuredCheckInAction(
  checkIn: {
    status?: string | null
    actualAmount?: number | null
    completionRate?: number | null
    restReasonTag?: string | null
  },
  unitLabel: string | null | undefined,
  locale: Locale,
  fallback?: string | null
): string | undefined {
  if (checkIn.status === "REST") {
    const label = locale === "zh" ? "主动休整" : "Intentional rest"
    const reason = checkIn.restReasonTag?.trim()
    const localizedReason = reason
      ? formatLocalizedRestReason(reason, locale)
      : undefined
    return localizedReason && !GENERIC_REST_REASONS.has(localizedReason)
      ? `${label} · ${localizedReason}`
      : label
  }

  if (
    (checkIn.status === "COMPLETED" || checkIn.status === "KEPT") &&
    typeof checkIn.actualAmount === "number" &&
    unitLabel?.trim()
  ) {
    const amount = `${checkIn.actualAmount} ${formatLocalizedUnit(
      checkIn.actualAmount,
      unitLabel,
      locale
    )}`
    return typeof checkIn.completionRate === "number"
      ? `${amount} · ${checkIn.completionRate}%`
      : amount
  }

  if (fallback) return localizeLegacyActionText(fallback, locale)
  if (checkIn.status === "COMPLETED") {
    return locale === "zh" ? "已完成" : "Completed"
  }
  return undefined
}
