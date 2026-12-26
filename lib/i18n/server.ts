import { cookies } from "next/headers"

import type { Locale } from "./index"

export const LOCALE_COOKIE_NAME = "habit_runner_locale"

export async function getRequestLocale(): Promise<Locale> {
  const cookieStore = await cookies()
  const locale = cookieStore.get(LOCALE_COOKIE_NAME)?.value
  return locale === "en" ? "en" : "zh"
}
