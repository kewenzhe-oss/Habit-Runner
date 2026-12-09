import * as z from "zod"

import { parseCalendarDate } from "@/lib/domain/date"

const CALENDAR_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{6})$/

export const calendarDateSchema = z
  .string()
  .regex(CALENDAR_DATE_REGEX, "Date must be YYYY-MM-DD")
  .refine((val) => {
    try {
      const parsed = parseCalendarDate(val)
      const year = parsed.getUTCFullYear()
      return year >= 1970 && year <= 2100
    } catch {
      return false
    }
  }, "Invalid calendar date")

export const ianaTimeZoneSchema = z
  .string()
  .min(1, "Time zone is required")
  .max(64)
  .refine((tz) => {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: tz })
      return true
    } catch {
      return false
    }
  }, "Invalid IANA time zone")

export const hexColorSchema = z
  .string()
  .regex(HEX_COLOR_REGEX, "Must be a valid hex color code")

export function getSafeExternalUrl(
  url: string | null | undefined
): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "https:" ? parsed.toString() : null
  } catch {
    return null
  }
}

export function isSafeExternalUrl(url: string | null | undefined): boolean {
  return getSafeExternalUrl(url) !== null
}
