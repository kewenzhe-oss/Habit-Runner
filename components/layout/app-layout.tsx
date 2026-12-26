import { cookies } from "next/headers"

import { I18nProvider, Locale } from "@/lib/i18n"
import { getCurrentUser } from "@/lib/session"
import { Toaster } from "@/components/ui/toaster"

import { LocalizedAppShell } from "./localized-app-shell"

interface AppLayoutProps {
  children: React.ReactNode
}

export async function AppLayout({ children }: AppLayoutProps) {
  const user = await getCurrentUser()
  const cookieStore = await cookies()
  const cookieLocale = cookieStore.get("habit_runner_locale")?.value
  const initialLocale: Locale =
    cookieLocale === "zh" || cookieLocale === "en" ? cookieLocale : "zh"
  return (
    <I18nProvider initialLocale={initialLocale}>
      <LocalizedAppShell
        user={{
          id: user?.id,
          name: user?.name,
          image: user?.image,
          email: user?.email,
          timezone: user?.timezone,
        }}
      >
        {children}
      </LocalizedAppShell>
      <Toaster />
    </I18nProvider>
  )
}
