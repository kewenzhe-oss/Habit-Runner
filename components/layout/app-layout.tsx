import { cookies } from "next/headers"

import { getDictionary, I18nProvider, Locale } from "@/lib/i18n"
import { getCurrentUser } from "@/lib/session"
import { Toaster } from "@/components/ui/toaster"
import Footer from "@/components/layout/footer"
import Navbar from "@/components/layout/navbar"
import { SkipToContentLink } from "@/components/layout/skip-to-content-link"
import { TimezoneSync } from "@/components/layout/timezone-sync"

interface AppLayoutProps {
  children: React.ReactNode
}

export async function AppLayout({ children }: AppLayoutProps) {
  const user = await getCurrentUser()
  const cookieStore = await cookies()
  const cookieLocale = cookieStore.get("habit_runner_locale")?.value
  const initialLocale: Locale =
    cookieLocale === "zh" || cookieLocale === "en" ? cookieLocale : "zh"
  const dict = getDictionary(initialLocale)

  return (
    <I18nProvider initialLocale={initialLocale}>
      <div
        lang={initialLocale === "zh" ? "zh-CN" : "en"}
        className="flex min-h-screen flex-col bg-background"
      >
        <SkipToContentLink />
        {user?.id && (
          <TimezoneSync
            userId={user.id}
            currentTimezone={user.timezone || "UTC"}
          />
        )}
        <Navbar
          isAuthenticated={Boolean(user?.id)}
          user={{
            name: user?.name,
            image: user?.image,
            email: user?.email,
          }}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className="container max-w-4xl flex-1 scroll-mt-16 px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-3 focus-visible:outline-none sm:px-6 sm:pt-7 md:px-8 md:pb-8"
        >
          {children}
        </main>
        <div className="hidden md:block">
          <Footer />
        </div>
      </div>
      <Toaster closeLabel={dict.common.notifications.closeNotification} />
    </I18nProvider>
  )
}
